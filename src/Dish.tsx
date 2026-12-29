import { useContext, useState } from 'react'
import { Catalog, artIndex, artLabels, artUrl } from './dishArt'
import type { Recipe } from './types'

const tones = ['#9a5741', '#376956', '#b06a24', '#ab4936', '#578091', '#487260', '#9d4e38', '#507066']
function sketch(name: string, index: number) {
  const hash = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0)
  const glaze = tones[hash % tones.length]
  const garnish = /chicken|turkey/.test(name) ? (
    <path d="M48 29Q48 17 59 16Q70 18 62 28L71 33L67 38L57 31Z" fill="#b4602e" stroke="#fff0c9" strokeWidth="2" />
  ) : /egg/.test(name) ? (
    <g>
      <ellipse cx="56" cy="25" rx="10" ry="13" fill="#fff9e1" />
      <circle cx="56" cy="28" r="6" fill="#f5ac2a" />
    </g>
  ) : /veg|spinach|pea|herb/.test(name) ? (
    <path d="M48 33Q39 20 48 17Q55 17 54 26Q55 12 68 16Q68 28 48 33Z" fill="#367846" />
  ) : null
  const fruit = (
    <g fill="#465581">
      <circle cx="31" cy="31" r="6" />
      <circle cx="42" cy="28" r="5" />
      <circle cx="40" cy="38" r="5" />
    </g>
  )
  const leaves = (
    <g fill="#6b9949">
      <path d="M42 38Q10 40 16 17Q35 15 42 38Z" />
      <path fill="#386445" d="M38 37Q33 9 54 12Q60 30 38 37Z" />
      <path d="M45 37Q48 19 68 23Q70 42 45 37Z" />
    </g>
  )
  const egg = (
    <g>
      <path fill="#fffdf1" d="M14 42C6 23 28 9 42 17C55 10 76 30 65 44C69 64 39 67 30 59Q11 61 14 42Z" />
      <circle fill="#ffb631" cx="40" cy="38" r="13" />
    </g>
  )
  if (index === 5) return egg
  if (index === 7)
    return (
      <g>
        <path fill="#bb723a" d="M14 34Q3 7 39 9Q78 6 66 35L65 66H14Z" />
        <rect x="20" y="21" width="40" height="39" rx="9" fill="#f5c576" />
        {leaves}
      </g>
    )
  if (index === 8)
    return (
      <g>
        <path d="M8 20Q40 1 72 20L40 72Z" fill="#f7bf55" />
        <path d="M9 20Q40 2 71 20" stroke="#b26a34" strokeWidth="10" />
        <g fill="#c14b30">
          <circle cx="30" cy="29" r="7" />
          <circle cx="51" cy="26" r="6" />
          <circle cx="41" cy="47" r="6" />
        </g>
      </g>
    )
  if (index === 9)
    return (
      <g>
        {[55, 43, 31].map((y) => (
          <ellipse key={y} cx="40" cy={y} rx="32" ry="13" fill="#fac271" stroke="#af6331" strokeWidth="4" />
        ))}
        {fruit}
      </g>
    )
  const rice = index === 2 || index === 10
  return (
    <g>
      <ellipse cx="40" cy="36" rx="35" ry="19" fill="#fff5d7" stroke={glaze} strokeWidth="3" />
      <ellipse
        cx="40"
        cy="35"
        rx="30"
        ry="14"
        fill={index === 0 ? '#e8c69a' : index === 3 || index === 6 ? '#e58938' : '#f7d477'}
      />
      {index === 0 ? (
        fruit
      ) : index === 1 ? (
        <>
          {leaves}
          <circle cx="29" cy="34" r="7" fill="#d65d3b" />
          <circle cx="55" cy="29" r="6" fill="#e57a40" />
        </>
      ) : index === 4 ? (
        [0, 6, 12, 18].map((y) => (
          <path key={y} d={'M12 ' + (26 + y) + 'q15 -15 28 0t28 0'} fill="none" stroke="#be5828" strokeWidth="4" />
        ))
      ) : rice ? (
        <>
          {Array.from({ length: 26 }, (_, i) => (
            <path
              key={i}
              d={'M' + (17 + ((i * 17) % 44)) + ' ' + (23 + ((i * 7) % 20)) + 'l5 -3'}
              stroke={i % 3 ? '#fff4d5' : '#b56a28'}
              strokeWidth="3"
            />
          ))}
          <circle cx="42" cy="28" r="8" fill={/chicken/i.test(name) ? '#b35429' : '#659847'} />
        </>
      ) : index === 3 || index === 6 ? (
        <>
          <path d="M20 33Q40 20 61 33T30 38" stroke="#fff1cb" fill="none" strokeWidth="4" />
          <path d="M30 24q-8 -6 0 -14m15 14q-8 -6 0 -14" stroke="#8c7864" strokeWidth="3" fill="none" />
        </>
      ) : null}
      {garnish}
      <path d="M5 36Q39 63 75 36Q70 70 40 70Q10 70 5 36Z" fill={glaze} />
      <path d="M14 49Q40 65 66 49" stroke="#fff4d2" strokeWidth="3" fill="none" />
      {index < 0 || index === 11 ? (
        <text x="40" y="42" fontSize="22" textAnchor="middle" fill="#493825">
          {name
            .split(' ')
            .slice(0, 2)
            .map((w) => [...w][0])
            .join('')
            .toUpperCase()}
        </text>
      ) : null}
    </g>
  )
}
export function Dish({ recipe: r }: { recipe: Pick<Recipe, 'name' | 'emoji' | 'imageUrl' | 'source'> }) {
  const catalog = useContext(Catalog)
  const [failed,setFailed]=useState('')
  const name = r.name.toLowerCase().trim().replace(/\s+/g, ' ')
  const explicit = r.emoji.startsWith('art:')
  const manual = r.source === 'user' && r.emoji && r.emoji !== 'auto' && !explicit
  if (manual) return <span aria-hidden="true">{r.emoji}</span>
  if (r.imageUrl && failed!==r.imageUrl && !explicit) return <img referrerPolicy="no-referrer" onError={()=>setFailed(r.imageUrl||'')} src={r.imageUrl} alt="" />
  if (!explicit && Object.hasOwn(catalog, name)) return <img src={artUrl(catalog[name])} alt="" />
  return (
    <svg className="dish-art" aria-hidden="true" viewBox="0 0 80 80" strokeLinejoin="round" strokeLinecap="round">
      {sketch(name, explicit ? artLabels.indexOf(r.emoji.slice(4)) : artIndex(name))}
    </svg>
  )
}
