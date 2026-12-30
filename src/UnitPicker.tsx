import { Dropdown } from './Dropdown'
import { useId, useState } from 'react'
import { unitOptionFor, unitOptionGroups } from './unitOptions'

export default function UnitPicker({ value, onChange, ariaLabel = 'Unit', required = false }: {
  value: string
  onChange: (value: string) => void
  ariaLabel?: string
  required?: boolean
}) {
  const selected = unitOptionFor(value)
  const custom = selected === null

  return <div className="unit-picker">
    <Dropdown
      aria-label={ariaLabel}
      value={custom ? '__custom__' : selected}
      onValueChange={choice => onChange(choice === '__custom__' ? '' : choice)}
    >
      {unitOptionGroups.map((group) => <optgroup key={group.label} label={group.label}>
        {group.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </optgroup>)}
      <option value="__custom__">Custom unit…</option>
    </Dropdown>
    {custom && <input
      aria-label={`${ariaLabel} custom unit`}
      autoFocus={value === ''}
      required={required}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder="e.g. tray or scoop"
    />}
  </div>
}


// Keep the grocery form short while allowing package sizes and household units.
const commonUnits = ['item', 'pack', 'bag', 'lb', 'oz', 'kg', 'g', 'L']
const otherUnits = unitOptionGroups.flatMap(group => group.options).filter(unit => !commonUnits.includes(unit.value))

export function GroceryUnitPicker({ value, onChange }: { value: string; onChange: (unit: string) => void }) {
  const selected = unitOptionFor(value)
  const [other, setOther] = useState(!selected || !commonUnits.includes(selected))
  const listId = useId()
  return <div className="unit-picker">
    <Dropdown aria-label="Grocery item unit" value={other ? 'other' : selected || 'item'}
      onValueChange={choice => {
        const custom = choice === 'other'
        setOther(custom)
        onChange(custom ? '' : choice)
      }}>
      {commonUnits.map(unit => <option key={unit} value={unit}>
        {unit.length > 2 ? unit[0].toUpperCase() + unit.slice(1) : unit}
      </option>)}
      <option value="other">Other unit…</option>
    </Dropdown>
    {other && <>
      <input aria-label="Other grocery unit" autoFocus={!value} required list={listId}
        value={value} onChange={e => onChange(e.target.value)} placeholder="e.g. carton" />
      <datalist id={listId}>
        {otherUnits.map(unit => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
      </datalist>
    </>}
  </div>
}
