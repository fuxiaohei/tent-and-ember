// Package audio 是音频层（TS src/game/audio 对应，P6 起实现）。
//
// 职责：BGM/音效播放、音频总线（game.yaml audio）、静音/音量设置。
// 平台注意：小程序/鸿蒙实验目标无音频（见 NSGo-调研报告），走平台能力探测降级。
package audio
