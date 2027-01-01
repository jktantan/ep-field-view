import { beforeEach, describe, expect, it, vi } from 'vitest'

const kitSpies = vi.hoisted(() => ({
  addComponent: vi.fn(),
  addTypeTemplate: vi.fn(),
  addPluginTemplate: vi.fn()
}))

vi.mock('@nuxt/kit', () => ({
  defineNuxtModule: <T>(definition: T) => definition,
  addComponent: kitSpies.addComponent,
  addTypeTemplate: kitSpies.addTypeTemplate,
  addPluginTemplate: kitSpies.addPluginTemplate
}))

import nuxtModule, { ELEMENT_PLUS_STYLE_PATHS } from '../src/nuxt'
import type { ModuleOptions } from '../src/nuxt'

interface NuxtTestContext {
  options: {
    css: string[]
    build: { transpile: string[] }
  }
}

interface TemplateCall {
  filename: string
  getContents: () => string
}

interface ModuleDefinition {
  meta: { name: string; configKey: string; compatibility: { nuxt: string } }
  defaults: { elementPlusStyles: boolean }
  setup: (options: ModuleOptions, nuxt: NuxtTestContext) => void
}

const moduleDefinition = nuxtModule as unknown as ModuleDefinition

function createNuxt(): NuxtTestContext {
  return { options: { css: [], build: { transpile: [] } } }
}

function runSetup(options: ModuleOptions = {}, nuxt = createNuxt()): NuxtTestContext {
  moduleDefinition.setup(options, nuxt)
  return nuxt
}

function templateArg(spy: { mock: { calls: unknown[][] } }, index = 0): TemplateCall {
  return spy.mock.calls[index][0] as TemplateCall
}

function expectedTypeTemplate(): string {
  return [
    "import type { ModuleOptions } from 'ep-field-view/nuxt'",
    '',
    "declare module '@nuxt/schema' {",
    '  interface NuxtConfig {',
    '    epFieldView?: ModuleOptions',
    '  }',
    '',
    '  interface NuxtOptions {',
    '    epFieldView?: ModuleOptions',
    '  }',
    '}',
    ''
  ].join('\n')
}

function expectedPluginTemplate(serializedOptions: string): string {
  return [
    "import { defineNuxtPlugin } from '#app'",
    "import EpFieldView from 'ep-field-view'",
    '',
    'export default defineNuxtPlugin((nuxtApp) => {',
    `  nuxtApp.vueApp.use(EpFieldView, ${serializedOptions})`,
    '})',
    ''
  ].join('\n')
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('nuxt module runtime', () => {
  it('declares its metadata and default options', () => {
    expect(moduleDefinition.meta).toEqual({
      name: 'ep-field-view',
      configKey: 'epFieldView',
      compatibility: { nuxt: '>=3.0.0' }
    })
    expect(moduleDefinition.defaults).toEqual({ elementPlusStyles: true })
  })

  it('injects dependency styles, own stylesheet and transpile by default', () => {
    const nuxt = runSetup()

    expect(nuxt.options.css).toEqual([...ELEMENT_PLUS_STYLE_PATHS, 'ep-field-view/style.css'])
    expect(nuxt.options.build.transpile).toEqual(['ep-field-view'])
    expect(kitSpies.addComponent.mock.calls.map((call) => call[0])).toEqual([
      { name: 'TextFormItem', export: 'TextFormItem', filePath: 'ep-field-view' },
      { name: 'JsonPreview', export: 'JsonPreview', filePath: 'ep-field-view' }
    ])
  })

  it('adds type and plugin templates with the expected contents', () => {
    runSetup()

    expect(kitSpies.addTypeTemplate).toHaveBeenCalledTimes(1)
    const typeTemplate = templateArg(kitSpies.addTypeTemplate)
    expect(typeTemplate.filename).toBe('types/ep-field-view.d.ts')
    expect(typeTemplate.getContents()).toBe(expectedTypeTemplate())

    expect(kitSpies.addPluginTemplate).toHaveBeenCalledTimes(1)
    const pluginTemplate = templateArg(kitSpies.addPluginTemplate)
    expect(pluginTemplate.filename).toBe('ep-field-view.mjs')
    expect(pluginTemplate.getContents()).toBe(expectedPluginTemplate('{}'))
  })

  it('keeps own style, transpile and component registration when elementPlusStyles is false', () => {
    const nuxt = runSetup({
      elementPlusStyles: false,
      emptyText: '无',
      separator: '、'
    })

    expect(nuxt.options.css).toEqual(['ep-field-view/style.css'])
    expect(nuxt.options.build.transpile).toEqual(['ep-field-view'])
    expect(kitSpies.addComponent).toHaveBeenCalledTimes(2)

    const pluginTemplate = templateArg(kitSpies.addPluginTemplate)
    const contents = pluginTemplate.getContents()
    expect(contents).toBe(expectedPluginTemplate('{"emptyText":"无","separator":"、"}'))
    expect(contents).not.toContain('elementPlusStyles')
  })

  it('deduplicates injected css and transpile entries while preserving order', () => {
    const existingCss = [
      ELEMENT_PLUS_STYLE_PATHS[0],
      'custom.css',
      ELEMENT_PLUS_STYLE_PATHS[2],
      'ep-field-view/style.css'
    ]
    const nuxt = createNuxt()
    nuxt.options.css.push(...existingCss)
    nuxt.options.build.transpile.push('ep-field-view', 'other-package')

    runSetup({ elementPlusStyles: true }, nuxt)

    expect(nuxt.options.css).toEqual([...existingCss, ELEMENT_PLUS_STYLE_PATHS[1], ELEMENT_PLUS_STYLE_PATHS[3]])
    expect(nuxt.options.build.transpile).toEqual(['ep-field-view', 'other-package'])
  })

  it('leaves css and transpile untouched when every entry is already present', () => {
    const nuxt = createNuxt()
    nuxt.options.css.push(...ELEMENT_PLUS_STYLE_PATHS, 'ep-field-view/style.css', 'tail.css')
    nuxt.options.build.transpile.push('ep-field-view')

    runSetup({ elementPlusStyles: true }, nuxt)

    expect(nuxt.options.css).toEqual([...ELEMENT_PLUS_STYLE_PATHS, 'ep-field-view/style.css', 'tail.css'])
    expect(nuxt.options.build.transpile).toEqual(['ep-field-view'])
    expect(kitSpies.addTypeTemplate).toHaveBeenCalledTimes(1)
    expect(kitSpies.addPluginTemplate).toHaveBeenCalledTimes(1)
  })
})
