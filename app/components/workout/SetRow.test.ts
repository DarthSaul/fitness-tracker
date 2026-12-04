import { describe, test, expect, vi } from 'vitest'
import { ref, computed, watch, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import SetRow from './SetRow.vue'

// vitest.setup.ts stubs ref/computed for composable tests; restore real Vue
// reactivity so the component's setup() function runs correctly when mounted.
vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('watch', watch)
vi.stubGlobal('nextTick', nextTick)

const mockSet = {
  id: 's1',
  setNumber: 1,
  reps: 10,
  weight: 135,
  effortTarget: null,
  rpe: null,
  notes: null,
}

describe('SetRow', () => {
  test('does not emit edit when editable=false', async () => {
    const wrapper = mount(SetRow, {
      props: { set: mockSet, completedSet: null, loading: false, editable: false },
      global: { stubs: { UIcon: true } },
    })
    await wrapper.find('[data-testid="set-row"]').trigger('click')
    expect(wrapper.emitted('edit')).toBeFalsy()
  })

  test.each([
    ['pending', null],
    ['completed', { id: 'cs1', reps: 12, weight: null }],
  ])('a %s bodyweight set has no weight column', (_state, completedSet) => {
    const bodyweightSet = { ...mockSet, reps: 12, weight: null }
    const wrapper = mount(SetRow, {
      props: { set: bodyweightSet, completedSet: completedSet as never, loading: false, editable: true, bodyweight: true },
      global: { stubs: { UIcon: true } },
    })
    const row = wrapper.find('[data-testid="set-row"]')
    expect(row.classes()).toContain('grid-cols-4')
    expect(row.findAll(':scope > *')).toHaveLength(4)
  })

  test('a weighted set keeps its weight column', () => {
    const wrapper = mount(SetRow, {
      props: { set: mockSet, completedSet: null, loading: false, editable: true },
      global: { stubs: { UIcon: true } },
    })
    const row = wrapper.find('[data-testid="set-row"]')
    expect(row.classes()).toContain('grid-cols-5')
    expect(row.text()).toContain('135')
  })

  test('emits edit when editable=true', async () => {
    const wrapper = mount(SetRow, {
      props: { set: mockSet, completedSet: null, loading: false, editable: true },
      global: { stubs: { UIcon: true } },
    })
    await wrapper.find('[data-testid="set-row"]').trigger('click')
    expect(wrapper.emitted('edit')).toBeTruthy()
  })
})
