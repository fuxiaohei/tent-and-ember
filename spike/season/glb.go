package main

// 最小 GLB 读器：只认 P3 烘焙约定的那一套（glTF 2.0、非索引三角形汤、float32 非归一化、
// 一个 accessor 一个 bufferView、无材质无压缩），够 spike 把树套件读回来。
// ⚠️ 勿复用到 P4：正式加载器是 P3.5 的 `internal/assets`（清单对账 + 可诊断错误）；
// 这里只是 spike 专用，结构索引只做下标检查、不做对账。

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"math"
	"os"
)

const (
	glbMagic          = 0x46546C67 // 'glTF'
	glbChunkJSON      = 0x4E4F534A // 'JSON'
	glbChunkBIN       = 0x004E4942 // 'BIN\0'
	glbComponentFloat = 5126
)

// glbNode 是一个节点的第一个图元：属性名（glTF 语义）→ float32 数组。
type glbNode struct {
	Name       string
	Vertices   int
	Attributes map[string][]float32
}

type glbJSON struct {
	Nodes []struct {
		Name string `json:"name"`
		Mesh *int   `json:"mesh"`
	} `json:"nodes"`
	Meshes []struct {
		Primitives []struct {
			Attributes map[string]int `json:"attributes"`
			Mode       *int           `json:"mode"`
		} `json:"primitives"`
	} `json:"meshes"`
	Accessors []struct {
		BufferView    int    `json:"bufferView"`
		ByteOffset    int    `json:"byteOffset"`
		ComponentType int    `json:"componentType"`
		Count         int    `json:"count"`
		Type          string `json:"type"`
		Normalized    bool   `json:"normalized"`
	} `json:"accessors"`
	BufferViews []struct {
		ByteOffset int `json:"byteOffset"`
		ByteLength int `json:"byteLength"`
		ByteStride int `json:"byteStride"`
	} `json:"bufferViews"`
}

var glbItemSize = map[string]int{"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

// readGlb 读一份 GLB，返回 节点名 → 节点。
func readGlb(path string) (map[string]*glbNode, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(raw) < 12 || binary.LittleEndian.Uint32(raw[0:]) != glbMagic {
		return nil, fmt.Errorf("%s: 不是 GLB", path)
	}
	var doc glbJSON
	var bin []byte
	for offset := 12; offset+8 <= len(raw); {
		length := int(binary.LittleEndian.Uint32(raw[offset:]))
		kind := binary.LittleEndian.Uint32(raw[offset+4:])
		body := raw[offset+8 : offset+8+length]
		switch kind {
		case glbChunkJSON:
			if err := json.Unmarshal(body, &doc); err != nil {
				return nil, fmt.Errorf("%s: JSON 块解析失败：%w", path, err)
			}
		case glbChunkBIN:
			bin = body
		}
		offset += 8 + length
	}
	if bin == nil {
		return nil, fmt.Errorf("%s: 没有 BIN 块", path)
	}

	out := make(map[string]*glbNode, len(doc.Nodes))
	for _, node := range doc.Nodes {
		if node.Mesh == nil {
			continue
		}
		if *node.Mesh < 0 || *node.Mesh >= len(doc.Meshes) {
			return nil, fmt.Errorf("%s: 节点 %s 的 mesh %d 越界", path, node.Name, *node.Mesh)
		}
		mesh := doc.Meshes[*node.Mesh]
		if len(mesh.Primitives) != 1 {
			return nil, fmt.Errorf("%s: 节点 %s 有 %d 个图元（烘焙约定是 1）", path, node.Name, len(mesh.Primitives))
		}
		primitive := mesh.Primitives[0]
		if primitive.Mode != nil && *primitive.Mode != 4 {
			return nil, fmt.Errorf("%s: 节点 %s 不是三角形图元", path, node.Name)
		}
		attributes := make(map[string][]float32, len(primitive.Attributes))
		vertices := 0
		for semantic, index := range primitive.Attributes {
			if index < 0 || index >= len(doc.Accessors) {
				return nil, fmt.Errorf("%s: %s 的 accessor %d 越界", path, semantic, index)
			}
			accessor := doc.Accessors[index]
			itemSize, ok := glbItemSize[accessor.Type]
			if !ok {
				return nil, fmt.Errorf("%s: %s 的类型 %s 不认得", path, semantic, accessor.Type)
			}
			if accessor.ComponentType != glbComponentFloat || accessor.Normalized {
				return nil, fmt.Errorf("%s: %s 不是 float32 非归一化", path, semantic)
			}
			if accessor.Count < 0 {
				return nil, fmt.Errorf("%s: %s 的 count %d 不合法", path, semantic, accessor.Count)
			}
			if accessor.BufferView < 0 || accessor.BufferView >= len(doc.BufferViews) {
				return nil, fmt.Errorf("%s: %s 的 bufferView %d 越界", path, semantic, accessor.BufferView)
			}
			view := doc.BufferViews[accessor.BufferView]
			if view.ByteStride != 0 {
				return nil, fmt.Errorf("%s: %s 用了 byteStride（烘焙约定是紧密排列）", path, semantic)
			}
			start := view.ByteOffset + accessor.ByteOffset
			values := make([]float32, accessor.Count*itemSize)
			for i := range values {
				at := start + i*4
				if at+4 > len(bin) {
					return nil, fmt.Errorf("%s: %s 越出 BIN 块", path, semantic)
				}
				values[i] = math.Float32frombits(binary.LittleEndian.Uint32(bin[at:]))
			}
			attributes[semantic] = values
			if semantic == "POSITION" {
				vertices = accessor.Count
			}
		}
		out[node.Name] = &glbNode{Name: node.Name, Vertices: vertices, Attributes: attributes}
	}
	return out, nil
}
