import { Children, isValidElement, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'

type Choice = { value: string; label: string; disabled?: boolean; group?: string; count?: number }

// Accept the same option and optgroup markup throughout the forms.
function choices(children: ReactNode, group?: string): Choice[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{ children: ReactNode; label?: string; value?: string; disabled?: boolean }>(child)) return []
    const props = child.props
    if (child.type === 'optgroup') return choices(props.children, props.label)
    const label = Children.toArray(props.children).join('').trim()
    return [{ label, value: String(props.value ?? label), disabled: props.disabled, group }]
  })
}

function usePanel(ref: RefObject<HTMLDivElement | null>, trigger?: RefObject<HTMLButtonElement | null>) {
  useLayoutEffect(() => {
    const panel = ref.current!
    const anchor = trigger?.current ?? panel.previousElementSibling as HTMLElement
    const viewport = window.visualViewport
    function place() {
      const box = anchor.getBoundingClientRect()
      const height = viewport?.height ?? window.innerHeight
      const top = viewport?.offsetTop ?? 0
      const width = Math.min(Math.max(box.width, panel.dataset.wide ? 352 : 232), window.innerWidth - 24)
      const below = height + top - box.bottom - 18
      const above = box.top - top - 18
      const up = below < Math.min(panel.scrollHeight, 330) && above > below
      panel.style.width = width + 'px'
      panel.style.maxHeight = Math.min(390, Math.max(120, up ? above : below)) + 'px'
      panel.style.left = Math.max(12, Math.min(box.left < window.innerWidth / 2 ? box.left : box.right - width, window.innerWidth - width - 12)) + 'px'
      panel.style.top = Math.max(top + 8, up ? box.top - panel.offsetHeight - 6 : box.bottom + 6) + 'px'
    }
    panel.showPopover?.()
    place()
    const observer = new ResizeObserver(place)
    observer.observe(panel)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    const initial = panel.querySelector<HTMLElement>('input, [aria-pressed=true]:not(:disabled)') ??
      panel.querySelector<HTMLElement>('button:not(:disabled)')
    initial?.focus({ preventScroll: true })
    if (initial) panel.scrollTop = Math.max(0, initial.offsetTop - 50)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
    }
  }, [ref, trigger])
}

function useDismiss(ref: RefObject<HTMLDivElement | null>, dismiss: () => void, trigger?: RefObject<HTMLButtonElement | null>) {
  useLayoutEffect(() => {
    function outside(event: Event) {
      const node = event.target as Node
      if (!ref.current?.contains(node) && !(trigger?.current ?? ref.current?.previousElementSibling)?.contains(node)) dismiss()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
    }
  }, [dismiss, trigger, ref])
}

function navigate(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  const { key, currentTarget: panel, target } = event
  if (key === 'Escape' || key === 'Tab') {
    if (key === 'Escape') event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  const input = target instanceof HTMLInputElement
  const items = Array.from(panel.querySelectorAll('button:not(:disabled)')) as HTMLButtonElement[]
  if (!items.length) return
  if (input && key === 'Enter') {
    event.preventDefault()
    items[0].click()
    return
  }
  if (input && !['ArrowDown', 'ArrowUp'].includes(key)) return
  const index = items.indexOf(target as HTMLButtonElement)
  const grid = panel.classList.contains('two-columns')
  const firstFull = items[0].classList.contains('full-choice')
  const step = grid ? 2 : 1
  const next: Record<string, number> = {
    Home: 0, End: items.length - 1, ArrowLeft: index - 1, ArrowRight: index + 1,
    ArrowDown: input ? 0 : firstFull && index === 0 ? 1 : index + step, ArrowUp: input ? items.length - 1 : index - step,
  }
  if (Object.hasOwn(next, key)) {
    event.preventDefault()
    if (next[key] < 0 && panel.querySelector('input')) panel.querySelector('input')?.focus()
    else items[Math.min(items.length - 1, Math.max(0, next[key]))].focus()
  }
}

export function ActionMenu({ id, children, close }: { id?: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  usePanel(ref)
  useDismiss(ref, close)
  return <div ref={ref} id={id} role="menu" popover="manual" className="mise-panel action-panel"
    onKeyDown={event => navigate(event, () => {
      const trigger = event.currentTarget.previousElementSibling as HTMLButtonElement
      trigger.focus({ preventScroll: true })
      close()
    })}>{children}</div>
}

type Props = {
  value: string | number | null
  onValueChange: (value: string) => void
  children?: ReactNode
  options?: Choice[]
  id?: string
  disabled?: boolean
  required?: boolean
  'aria-label'?: string
  'data-initial-focus'?: boolean
}

export function Dropdown({ value, onValueChange, children, options, required, ...props }: Props) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const list = options ?? choices(children)
  const selected = list.find(item => item.value === String(value)) ?? list[0]
  // On iPhone, a tap in a floating list can activate an input behind it.
  // Let iOS own hit testing and focus for ordinary, non-searchable lists.
  if (list.length < 12 && typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none')) {
    return <select {...props} className="mise-select" value={selected?.value ?? ''}
      required={required} onChange={event => onValueChange(event.currentTarget.value)}>
      {options ? list.map(item => <option key={item.value} value={item.value}
        disabled={item.disabled || (!!required && !item.value)}>
        {item.label}{item.count === undefined ? '' : ' (' + item.count + ')'}
      </option>) : children}
    </select>
  }
  function show() {
    setHost(trigger.current?.closest('dialog') ?? document.body)
  }
  function close() {
    setHost(null)
    trigger.current?.focus({ preventScroll: true })
  }
  return <>
    <button {...props} type="button" ref={trigger} className="mise-select"
      aria-expanded={!!host} aria-controls={host ? id : undefined}
      aria-label={props['aria-label'] ? props['aria-label'] + ', ' + selected?.label : undefined}
      onClick={() => host ? close() : show()}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show() }
      }}>
      <span>{selected?.label}</span><ChevronDown size={16} aria-hidden />
    </button>
    {host && createPortal(<Options id={id} trigger={trigger} options={list} selected={selected}
      required={required} dismiss={() => setHost(null)} close={close}
      choose={choice => { close(); onValueChange(choice) }} />, host)}
  </>
}

function Options({ id, trigger, options, selected, required, close, dismiss, choose }: {
  id: string; trigger: RefObject<HTMLButtonElement | null>; options: Choice[]; selected?: Choice
  required?: boolean; close: () => void; dismiss: () => void; choose: (value: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [query, search] = useState('')
  const counts = options.some(item => item.count !== undefined)
  const searchable = options.length >= 12
  const grid = options.length >= 5 && options.every(item => item.label.length <= 14 && !item.group)
  const visible = options.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()))
  usePanel(ref, trigger)
  useDismiss(ref, dismiss, trigger)
  return <div id={id} ref={ref} popover="manual" role="group" aria-label="Choices"
    className={'mise-panel' + (grid ? ' two-columns' : '')}
    data-wide={grid || searchable || options.some(o => o.label.length > 24) ? 'yes' : undefined}
    onKeyDown={event => navigate(event, close)}>
    {searchable && <label className="choice-search"><Search size={16} />
      <input type="search" aria-label="Search options" placeholder="Search options…" value={query}
        onChange={e => search(e.target.value)} />
    </label>}
    {!visible.length && <p>No matching options</p>}
    {visible.map((item, index) => <ChoiceRow key={item.value} item={item}
      heading={item.group !== visible[index - 1]?.group ? item.group : undefined}
      full={counts && !item.value} checked={item === selected} disabled={!!required && !item.value} choose={choose} />)}
  </div>
}

function ChoiceRow({ item, heading, full, checked, disabled, choose }: {
  item: Choice; heading?: string; full: boolean; checked: boolean; disabled: boolean; choose: (v: string) => void
}) {
  return <>
    {heading && <strong>{heading}</strong>}
    <button type="button" className={full ? 'full-choice' : undefined} aria-pressed={checked}
      disabled={disabled || item.disabled} onClick={() => choose(item.value)}>
      {item.label}{checked && <Check size={16} aria-hidden />}
      {item.count !== undefined && <span>{item.count}</span>}
    </button>
  </>
}
