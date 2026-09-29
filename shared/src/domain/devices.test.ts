import { describe, expect, it } from 'vitest'

import { toSensorBody } from './devices'

/**
 * 传感器台账提交映射单测(R3-3):字段一一对应,映射即浅拷贝——
 * 钉住"新对象、同键值"语义(改写体不得污染表单值袋)。
 */

describe('toSensorBody', () => {
  it('全字段表单值原样透传(含 null 档与布尔档)', () => {
    const values = {
      code: 'S-001',
      name: '土壤温湿度',
      modelId: 3,
      commDeviceId: '',
      plotId: '',
      downLimit: -10,
      upLimit: 60,
      alertEnabled: true,
      portNum: null,
      correctValue: null,
      sortOrder: 0,
      memo: '',
    }
    expect(toSensorBody(values)).toEqual(values)
  })

  it('空表单值袋透传为空对象', () => {
    expect(toSensorBody({})).toEqual({})
  })

  it('浅拷贝:产出新对象,写体改动不回污表单值袋', () => {
    const values: Record<string, string | number | null> = { code: 'S-002', downLimit: 1 }
    const body = toSensorBody(values)
    body.code = 'S-999'
    expect(values.code).toBe('S-002')
  })
})
