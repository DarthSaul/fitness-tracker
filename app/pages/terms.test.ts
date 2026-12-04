/**
 * Tests for app/pages/terms.vue — the public Terms of Use.
 *
 * Users accept these terms before they can post (App Store Guideline 1.2).
 * These tests pin what Apple looks for in them: no tolerance for
 * objectionable content or abusive users, reports reviewed within 24 hours,
 * and removal of violating content and of the account that posted it. If one
 * of these assertions is in the way, change the terms and their version
 * together; don't delete the commitment.
 */
import { describe, test, expect, vi } from 'vitest'
import { ref, computed } from 'vue'
import { mount } from '@vue/test-utils'
import { TERMS_VERSION } from '../../shared/utils/terms'

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
// Auto-imported from shared/utils in the app.
vi.stubGlobal('TERMS_VERSION', TERMS_VERSION)

const definePageMeta = vi.fn()
vi.stubGlobal('definePageMeta', definePageMeta)
vi.stubGlobal('useSeoMeta', vi.fn())
vi.stubGlobal('useHead', vi.fn())
vi.stubGlobal('useRuntimeConfig', () => ({ public: { appUrl: 'https://app.example' } }))

const NuxtLinkStub = {
  name: 'NuxtLink',
  props: { to: { type: String, required: true } },
  template: '<a :href="to"><slot /></a>',
}

async function mountTerms(): Promise<ReturnType<typeof mount>> {
  const Terms = (await import('./terms.vue')).default
  return mount(Terms, { global: { stubs: { NuxtLink: NuxtLinkStub } } })
}

describe('terms of use page', () => {
  test('renders in the public marketing shell', async () => {
    await mountTerms()

    expect(definePageMeta).toHaveBeenCalledWith({ layout: 'marketing' })
  })

  test('its "Last updated" date is the version users accept', async () => {
    const text = (await mountTerms()).text()
    const [year, month, day] = TERMS_VERSION.split('-').map(Number)
    const expected = new Date(Date.UTC(year!, month! - 1, day!))
      .toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' })

    expect(text).toContain('Terms of Use')
    expect(text).toContain(`Last updated: ${expected}`)
  })

  test('has every required section', async () => {
    const headings = (await mountTerms()).findAll('h2').map(h => h.text())

    expect(headings).toEqual([
      'Who can use the app',
      'Your account',
      'Your content',
      'Community rules',
      'Reporting and blocking',
      'What we do about violations',
      'Fitness disclaimer',
      'Termination',
      'Changes to these terms',
      'Contact',
    ])
  })

  test('sets the minimum age at 13', async () => {
    expect((await mountTerms()).text()).toContain('at least 13 years old')
  })

  test('grants a licence to display content, limited to running the app', async () => {
    const text = (await mountTerms()).text()

    expect(text).toContain('You keep ownership of your content')
    expect(text).toMatch(/licence to store, copy,\s+resize and display it/)
  })

  test('states the Guideline 1.2 commitments plainly', async () => {
    const text = (await mountTerms()).text()

    expect(text).toContain('There is no tolerance for objectionable content or abusive users.')
    expect(text).toContain('Reports are reviewed within 24 hours.')
    expect(text).toContain('Content that breaks these rules is removed, and the account that posted it can be removed.')
  })

  test('says it is not medical advice', async () => {
    expect((await mountTerms()).text()).toContain('It is not medical advice')
  })

  test('links to the privacy policy and gives the same contact address', async () => {
    const wrapper = await mountTerms()
    const hrefs = wrapper.findAll('a').map(a => a.attributes('href'))

    expect(hrefs).toContain('/privacy')
    expect(hrefs).toContain('mailto:graves.saul@gmail.com')
  })
})
