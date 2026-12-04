import { describe, test, expect, vi } from 'vitest'
import { ref, computed, watch, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import SetLogDrawer from './SetLogDrawer.vue'

// vitest.setup.ts stubs ref/computed for composable tests; restore real Vue
// reactivity so the component's setup() function runs correctly when mounted.
vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('watch', watch)
vi.stubGlobal('nextTick', nextTick)

const mockSet = {
  id: 's1',
  setNumber: 3,
  reps: 10,
  weight: 135,
  effortTarget: null,
  rpe: null,
  notes: null,
}

// Stub UDrawer: render #content slot and expose title/description as data attributes
// so tests can assert on the accessibility labels passed to the drawer.
const stubs = {
  UDrawer: { template: '<div :data-title="$attrs.title" :data-description="$attrs.description"><slot name="content" /></div>', inheritAttrs: false },
  UButton: { template: '<button v-bind="$attrs" @click="$emit(\'click\')"><slot /></button>', inheritAttrs: false },
  UIcon: true,
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockExtraSet = {
  id: 'extra-s1',
  setNumber: null,
  reps: null,
  weight: null,
  effortTarget: null,
  rpe: null,
  notes: null,
} as any

describe('SetLogDrawer', () => {
  test('renders set number in visible heading', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false },
      global: { stubs },
    })
    expect(wrapper.find('h3').text()).toContain('Set 3')
  })

  test('passes set number as accessible drawer title and description', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false },
      global: { stubs },
    })
    const drawer = wrapper.find('[data-title]')
    expect(drawer.attributes('data-title')).toBe('Set 3')
    expect(drawer.attributes('data-description')).toContain('set 3')
  })

  test('renders "Extra Set" as title when set.setNumber is null', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockExtraSet, completedSet: null, open: true, loading: false },
      global: { stubs },
    })
    expect(wrapper.find('h3').text()).toBe('Extra Set')
  })

  test('passes "extra set" as accessible drawer title and description when setNumber is null', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockExtraSet, completedSet: null, open: true, loading: false },
      global: { stubs },
    })
    const drawer = wrapper.find('[data-title]')
    expect(drawer.attributes('data-title')).toBe('Extra Set')
    expect(drawer.attributes('data-description')).toContain('extra set')
  })

  test('pre-fills weight and reps as blank for extra sets with no completedSet', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockExtraSet, completedSet: null, open: true, loading: false },
      global: { stubs },
    })
    const weightInput = wrapper.find<HTMLInputElement>('#drawer-weight')
    const repsInput = wrapper.find<HTMLInputElement>('#drawer-reps')
    // null editWeight/editReps renders as empty input
    expect(weightInput.element.value).toBe('')
    expect(repsInput.element.value).toBe('')
  })

  test('shows delete button when canDelete is true', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false, canDelete: true },
      global: { stubs },
    })
    expect(wrapper.text()).toContain('Delete Set')
  })

  test('does not show delete button when canDelete is false', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false, canDelete: false },
      global: { stubs },
    })
    expect(wrapper.text()).not.toContain('Delete Set')
  })

  test('does not show delete button when canDelete is undefined', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false },
      global: { stubs },
    })
    expect(wrapper.text()).not.toContain('Delete Set')
  })

  test('emits delete event when delete button is clicked', async () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false, canDelete: true },
      global: { stubs },
    })
    // UButton stub renders as a <button>; find the delete button by its text
    const buttons = wrapper.findAll('button')
    const deleteBtn = buttons.find(b => b.text() === 'Delete Set')
    expect(deleteBtn).toBeDefined()
    await deleteBtn!.trigger('click')
    expect(wrapper.emitted('delete')).toBeTruthy()
  })

  // Closing is the parent's call: it clears the editing context once the delete
  // has persisted. Emitting close here as well shut the drawer on a FAILED
  // delete, so the set looked deleted when it was not.
  test('does not close itself when delete is clicked', async () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false, canDelete: true },
      global: { stubs },
    })
    const deleteBtn = wrapper.findAll('button').find(b => b.text() === 'Delete Set')
    await deleteBtn!.trigger('click')

    expect(wrapper.emitted('delete')).toBeTruthy()
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  test('inputs are blank when isSwapped is true and completedSet is null', async () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false, isSwapped: true },
      global: { stubs },
    })
    const weightInput = wrapper.find<HTMLInputElement>('#drawer-weight')
    const repsInput = wrapper.find<HTMLInputElement>('#drawer-reps')
    expect(weightInput.element.value).toBe('')
    expect(repsInput.element.value).toBe('')
  })

  test('does not render Target text when isSwapped is true', () => {
    const wrapper = mount(SetLogDrawer, {
      props: { set: mockSet, completedSet: null, open: true, loading: false, isSwapped: true },
      global: { stubs },
    })
    expect(wrapper.text()).not.toContain('Target:')
  })

  describe('bodyweight exercise', () => {
    const bodyweightSet = { ...mockSet, reps: 12, weight: null }

    function logButton(wrapper: ReturnType<typeof mount>) {
      return wrapper.findAll('button').find(b => b.text() === 'Log Set')!
    }

    test('asks for reps only', () => {
      const wrapper = mount(SetLogDrawer, {
        props: { set: bodyweightSet, completedSet: null, open: true, loading: false, bodyweight: true },
        global: { stubs },
      })
      expect(wrapper.find('#drawer-weight').exists()).toBe(false)
      expect(wrapper.find('#drawer-reps').exists()).toBe(true)
      expect(wrapper.find('[data-description]').attributes('data-description')).toBe('Enter reps for set 3')
      expect(wrapper.text()).toContain('Target: 12 reps')
    })

    test('logs reps with no weight', async () => {
      const wrapper = mount(SetLogDrawer, {
        props: { set: bodyweightSet, completedSet: null, open: true, loading: false, bodyweight: true },
        global: { stubs },
      })
      await wrapper.find('#drawer-reps').setValue('15')
      await logButton(wrapper).trigger('click')
      expect(wrapper.emitted('log')!.at(-1)).toEqual([15, null])
    })

    // A weight logged before the exercise became bodyweight isn't wiped by a
    // reps-only edit the user can't see it in.
    test('keeps a weight already logged on the set', async () => {
      const completedSet = { id: 'cs1', reps: 10, weight: 25 } as never
      const wrapper = mount(SetLogDrawer, {
        props: { set: bodyweightSet, completedSet, open: true, loading: false, bodyweight: true },
        global: { stubs },
      })
      await wrapper.find('#drawer-reps').setValue('11')
      await logButton(wrapper).trigger('click')
      expect(wrapper.emitted('log')!.at(-1)).toEqual([11, 25])
    })
  })
})
