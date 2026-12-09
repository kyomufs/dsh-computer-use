import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectiveConfig, resolveDisplay, val } from '../lib/normalize.js'

test('val разворачивает живое поле Schema', () => {
  assert.equal(val({ get: () => ':0' }, ':99'), ':0')
  assert.equal(val({ get: () => undefined }, ':99'), ':99')
  assert.equal(val(undefined, false), false)
  assert.equal(val(true, false), true)
})

test('effectiveConfig: дефолты', () => {
  const c = effectiveConfig({})
  assert.equal(c.display, ':99')
  assert.equal(c.allowUserSession, false)
  assert.equal(c.panel.enabled, true)
  assert.equal(c.panel.port, 4599)
})

test('effectiveConfig: мусорный display схлопывается в :99', () => {
  assert.equal(effectiveConfig({ display: 'both' }).display, 'both')
  assert.equal(effectiveConfig({ display: 'wayland' }).display, ':99')
  assert.equal(effectiveConfig({ display: 42 }).display, ':99')
})

test('effectiveConfig: allowUserSession только по явному true', () => {
  assert.equal(effectiveConfig({ allowUserSession: true }).allowUserSession, true)
  assert.equal(effectiveConfig({ allowUserSession: 'true' }).allowUserSession, true)
  assert.equal(effectiveConfig({ allowUserSession: 1 }).allowUserSession, false)
  assert.equal(effectiveConfig({ allowUserSession: { get: () => true } }).allowUserSession, true)
  assert.equal(effectiveConfig({ allowUserSession: { get: () => false } }).allowUserSession, false)
})

test('effectiveConfig: панель', () => {
  assert.equal(effectiveConfig({ panel: { enabled: false } }).panel.enabled, false)
  assert.equal(effectiveConfig({ panel: { enabled: { get: () => false } } }).panel.enabled, false)
  assert.equal(effectiveConfig({ panel: { port: 0 } }).panel.port, 4599)
  assert.equal(effectiveConfig({ panel: { port: 5001 } }).panel.port, 5001)
})

test('resolveDisplay: both по умолчанию даёт :99', () => {
  assert.equal(resolveDisplay(effectiveConfig({ display: 'both' })), ':99')
  assert.equal(resolveDisplay(effectiveConfig({ display: ':0', allowUserSession: true })), ':0')
})

test('resolveDisplay: :0 закрыт без allowUserSession', () => {
  assert.throws(() => resolveDisplay(effectiveConfig({}), ':0'), /allowUserSession/)
  assert.throws(() => resolveDisplay(effectiveConfig({ display: ':0' })), /allowUserSession/)
})

test('resolveDisplay: чужой дисплей отвергается', () => {
  assert.throws(() => resolveDisplay(effectiveConfig({}), ':1'), /неизвестный дисплей/)
})
