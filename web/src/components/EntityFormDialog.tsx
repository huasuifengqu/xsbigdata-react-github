import { busyModalClose } from '@shared/utils/dialogClose'
import {
  Button,
  Flex,
  Input,
  InputNumber,
  Modal,
  Select,
  Switch,
  Typography,
  theme as antdTheme,
} from 'antd'
import { useId } from 'react'
import type { ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import type { Control, RegisterOptions } from 'react-hook-form'
import type { FormValues } from '../types/form'

// 类型再导出:页面从本组件统一取表单类型(API 层直接从 types/form 导入)
export type { FormValues }

/**
 * 配置驱动的表单弹窗:一份字段配置生成编辑表单,
 * 校验用 react-hook-form 内置规则(required/pattern/min/max,文案 `${label}不能为空`)。
 * 由父组件条件挂载({dlg && <EntityFormDialog/>})保证每次打开全新实例,无需 reset。
 * values 即初始表单值;提交时原样回调 onSave(values),不做字段剔除(字段集差异由调用方表达)。
 * 控件层为 antd 控件(Input/InputNumber/Select/Switch),状态走 rhf:
 * 统一经 Controller 受控——antd 控件 onChange 形态各异由 Controller 抹平,且
 * 禁用 register 直展(antd Input 的 ref 是命令式句柄,register 依赖 ref.value 读值),
 * 错误态 status="error" + 自渲染错误文案(antd Form.Item 不适用于 rhf)。
 */

interface FieldBase {
  name: string
  label: string
  required?: boolean
  disabled?: boolean
  helperText?: string
  /** 仅新增弹窗渲染(如初始密码);编辑弹窗隐藏且不参与提交。 */
  addOnly?: boolean
  placeholder?: string
}

export type FormField =
  | (FieldBase & {
      control: 'text' | 'password'
      autoComplete?: string
      pattern?: { re: RegExp; message: string }
    })
  | (FieldBase & { control: 'textarea'; rows?: number })
  | (FieldBase & { control: 'number'; min?: number; max?: number; precision?: number })
  | (FieldBase & {
      control: 'select'
      options: readonly { value: string | number; label: string }[]
      multiple?: boolean
    })
  | (FieldBase & { control: 'switch' })

function rulesOf(f: FormField): RegisterOptions {
  const rules: RegisterOptions = {}
  if (f.required) rules.required = `${f.label}不能为空`
  if (f.control === 'text' || f.control === 'password') {
    if (f.pattern) rules.pattern = { value: f.pattern.re, message: f.pattern.message }
  }
  if (f.control === 'number') {
    rules.setValueAs = (v: unknown) => (v === '' || v === null ? null : Number(v))
    if (f.min !== undefined) rules.min = { value: f.min, message: `${f.label}不能小于 ${f.min}` }
    if (f.max !== undefined) rules.max = { value: f.max, message: `${f.label}不能大于 ${f.max}` }
  }
  return rules
}

/** 字段外壳:label 在上 + 控件 + helper/错误文案(rhf 驱动,role="alert" 供读屏)。 */
function FieldShell({
  label,
  error,
  helper,
  children,
}: {
  label: string
  error: string | undefined
  helper: string | undefined
  children: ReactNode
}) {
  const { token } = antdTheme.useToken()
  return (
    <div>
      <div style={{ marginBottom: token.marginXS }}>
        <Typography.Text>{label}</Typography.Text>
      </div>
      {children}
      {(error || helper) && (
        <div style={{ marginTop: token.marginXXS }} role={error ? 'alert' : undefined}>
          {error ? (
            <Typography.Text type="danger">{error}</Typography.Text>
          ) : (
            <Typography.Text type="secondary">{helper}</Typography.Text>
          )}
        </div>
      )}
    </div>
  )
}

function FieldControl({
  field,
  control,
  error,
}: {
  field: FormField
  control: Control<FormValues>
  error: string | undefined
}) {
  const { token } = antdTheme.useToken()
  const rules = rulesOf(field)
  // exactOptionalPropertyTypes 下可选 prop 不得显式传 undefined,条件展开代替;
  // status 无错传 ''(antd InputStatus 联合含 '' 即"无状态"语义);注解防字面量拓宽
  const disabledProps = field.disabled ? { disabled: true } : {}
  const placeholderProps = field.placeholder ? { placeholder: field.placeholder } : {}
  const statusProps: { status: '' | 'error' } = { status: error ? 'error' : '' }
  switch (field.control) {
    case 'textarea':
      return (
        <FieldShell label={field.label} error={error} helper={field.helperText}>
          <Controller
            name={field.name}
            control={control}
            rules={rules}
            render={({ field: f }) => (
              <Input.TextArea
                {...f}
                value={(f.value ?? '') as string}
                rows={field.rows ?? 3}
                {...statusProps}
                {...disabledProps}
                {...placeholderProps}
                style={{ width: '100%' }}
              />
            )}
          />
        </FieldShell>
      )
    case 'number':
      return (
        <FieldShell label={field.label} error={error} helper={field.helperText}>
          <Controller
            name={field.name}
            control={control}
            rules={rules}
            render={({ field: f }) => (
              <InputNumber
                {...f}
                value={(f.value ?? null) as number | null}
                {...(field.min !== undefined ? { min: field.min } : {})}
                {...(field.max !== undefined ? { max: field.max } : {})}
                {...(field.precision !== undefined ? { precision: field.precision } : {})}
                step={field.precision ? 1 / 10 ** field.precision : 1}
                {...statusProps}
                {...disabledProps}
                {...placeholderProps}
                style={{ width: '100%' }}
              />
            )}
          />
        </FieldShell>
      )
    case 'select':
      return (
        <FieldShell label={field.label} error={error} helper={field.helperText}>
          <Controller
            name={field.name}
            control={control}
            rules={rules}
            render={({ field: f }) => (
              <Select
                {...f}
                value={
                  field.multiple
                    ? ((f.value ?? []) as (string | number)[])
                    : ((f.value ?? undefined) as string | number | undefined)
                }
                {...(field.multiple ? { mode: 'multiple' as const } : {})}
                options={field.options.map((o) => ({ ...o }))}
                {...statusProps}
                {...disabledProps}
                {...placeholderProps}
                style={{ width: '100%' }}
              />
            )}
          />
        </FieldShell>
      )
    case 'switch':
      return (
        <Controller
          name={field.name}
          control={control}
          rules={rules}
          render={({ field: f }) => (
            <Flex
              align="center"
              gap={token.marginXS}
              wrap="wrap"
              style={{ paddingBlock: token.marginXXS }}
            >
              <Switch
                checked={Boolean(f.value)}
                onChange={(checked) => f.onChange(checked)}
                {...disabledProps}
              />
              <Typography.Text>{field.label}</Typography.Text>
              {field.helperText && (
                <Typography.Text type="secondary">{error ?? field.helperText}</Typography.Text>
              )}
            </Flex>
          )}
        />
      )
    default: {
      const autoCompleteProps =
        'autoComplete' in field && field.autoComplete ? { autoComplete: field.autoComplete } : {}
      return (
        <FieldShell label={field.label} error={error} helper={field.helperText}>
          <Controller
            name={field.name}
            control={control}
            rules={rules}
            render={({ field: f }) =>
              field.control === 'password' ? (
                <Input.Password
                  {...f}
                  value={(f.value ?? '') as string}
                  {...statusProps}
                  {...disabledProps}
                  {...placeholderProps}
                  {...autoCompleteProps}
                  style={{ width: '100%' }}
                />
              ) : (
                <Input
                  {...f}
                  value={(f.value ?? '') as string}
                  {...statusProps}
                  {...disabledProps}
                  {...placeholderProps}
                  {...autoCompleteProps}
                  style={{ width: '100%' }}
                />
              )
            }
          />
        </FieldShell>
      )
    }
  }
}

export function EntityFormDialog({
  title,
  fields,
  values,
  mode = 'edit',
  saving = false,
  saveText = '保存',
  width = 560,
  extra,
  onSave,
  onClose,
}: {
  title: string
  fields: readonly FormField[]
  values: FormValues
  /** create = 新增弹窗(addOnly 字段渲染),edit = 编辑弹窗(addOnly 字段隐藏且不参与提交)。 */
  mode?: 'create' | 'edit'
  saving?: boolean
  saveText?: string
  width?: number
  /** 插入表单底部的自定义内容(错误提示/自定义控件)。 */
  extra?: ReactNode
  onSave: (values: FormValues) => void
  onClose: () => void
}) {
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: values })
  const { token } = antdTheme.useToken()
  // 审查修复 M-R3:表单 id 由 useId 派生,替代硬编码 "entity-form"——
  // 同页并存多个实例(如新增/编辑双弹窗)时提交按钮经 form 关联各自表单,不再串窗
  const formId = useId()

  return (
    <Modal
      open
      title={title}
      width={width}
      onCancel={onClose}
      destroyOnHidden
      {...busyModalClose(saving)}
      footer={[
        <Button key="cancel" onClick={onClose}>
          取消
        </Button>,
        <Button key="save" type="primary" htmlType="submit" form={formId} loading={saving}>
          {saveText}
        </Button>,
      ]}
    >
      <form
        id={formId}
        noValidate
        onSubmit={handleSubmit((v) => onSave(v))}
        style={{ paddingTop: token.marginXXS }}
      >
        <Flex vertical gap={token.margin}>
          {fields
            .filter((f) => !(f.addOnly && mode === 'edit'))
            .map((f) => (
              <FieldControl
                key={f.name}
                field={f}
                control={control}
                error={errors[f.name]?.message}
              />
            ))}
          {extra}
        </Flex>
      </form>
    </Modal>
  )
}
