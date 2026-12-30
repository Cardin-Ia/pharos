import { Check, Copy, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSettings, type BuddyId } from '../store/settings'
import { cheer, toast, ui, useUi } from '../store/ui'
import { uid } from '../store/persist'
import { ratio } from '../theme/contrast'
import { findTheme, FONTS, LOOKS, THEMES, type BackgroundId, type LookId, type Theme } from '../theme/themes'
import { useThemeId } from '../theme/useThemeId'
import { useLayout } from '../store/layout'
import { putMedia } from '../backgrounds/media'
import { BUDDIES } from '../buddies/list'
import { BuddySettings } from './BuddySettings'
import { DepthRow } from './Depth'
import { BackPeek, SizePeek, Swatch, ThemePeek, WorldPeek } from './Peek'
import { WorldSwitches } from '../world/Switches'
import { DressAll } from './Dress'
import { ShareTheme } from '../share/ShareTheme'
import { Button, cx, Dialog, IconButton, pickFile, Radios, Row, Segmented, Slider, Switch, timeOf } from './kit'

const BGS: { id: BackgroundId; name: string; kind: 'Scene' | 'Shader' | 'Still' | 'Yours' }[] = [
  { id: 'bedroom', name: 'Cozy bedroom', kind: 'Scene' },
  { id: 'reef', name: 'Underwater reef', kind: 'Scene' },
  { id: 'station', name: 'Space station', kind: 'Scene' },
  { id: 'city', name: 'Rainy city', kind: 'Scene' },
  { id: 'garden', name: 'Japanese garden', kind: 'Scene' },
  { id: 'cabin', name: 'Mountain cabin', kind: 'Scene' },
  { id: 'islands', name: 'Floating islands', kind: 'Scene' },
  { id: 'aquarium', name: 'Aquarium', kind: 'Scene' },
  { id: 'harbor', name: 'Miniature harbor', kind: 'Scene' },
  { id: 'lighthouse', name: 'Lighthouse', kind: 'Scene' }, { id: 'lens', name: 'Great lens', kind: 'Scene' },
  { id: 'aurora', name: 'Aurora', kind: 'Shader' }, { id: 'contours', name: 'Depth lines', kind: 'Shader' }, { id: 'radar', name: 'Radar sweep', kind: 'Shader' }, { id: 'flags', name: 'Signal flags', kind: 'Shader' },
  { id: 'godrays', name: 'Lamp rays', kind: 'Shader' }, { id: 'mesh', name: 'Soft swirl', kind: 'Shader' },
  { id: 'gradient', name: 'Gradient', kind: 'Still' }, { id: 'none', name: 'Plain', kind: 'Still' }, { id: 'image', name: 'My image', kind: 'Yours' }, { id: 'video', name: 'My video', kind: 'Yours' },
]

export function ThemeSheet() {
  const open = useUi((s) => s.sheet === 'themes')
  const [tab, setTab] = useState<'themes' | 'background' | 'buddy' | 'edit'>('themes')
  if (!open) return null
  return (
    <Dialog open onClose={() => { setTab('themes'); ui({ sheet: 'none' }) }} title="Looks" className="drawer looks">
      <DepthRow />
      <Segmented label="Section" value={tab} set={setTab} options={[{ id: 'themes', name: 'Themes' }, { id: 'edit', name: 'Editor' }, { id: 'background', name: 'Background' }, { id: 'buddy', name: 'Buddy' }]} />
      {tab === 'themes' && <><Pick edit={() => setTab('edit')} /><AutoThemes /><ShareTheme /><DressAll /></>}
      {tab === 'edit' && <Edit />}
      {tab === 'background' && <Backdrop />}
      {tab === 'buddy' && <BuddyPick />}
    </Dialog>
  )
}

export function Pick({ edit }: { edit: () => void }) {
  const { customThemes, set, removeTheme } = useSettings()
  const theme = useThemeId()
  return (
    <Radios className="theme-grid" label="Theme">
      {[...THEMES, ...customThemes].map((t) => (
        <div key={t.id} className="theme-wrap">
          <button type="button" role="radio" aria-checked={theme === t.id} className="theme-card" data-look={t.look} onClick={() => set({ theme: t.id, background: null })} style={{
            background: `linear-gradient(150deg, ${t.colors.bg}, ${t.colors.bg2})`, color: t.colors.ink, fontFamily: FONTS[t.fonts.body], borderRadius: Math.min(22, t.radius),
          }}>
            <span className="theme-mini" style={{ background: t.colors.surface, borderRadius: t.radius / 2, border: `${t.border}px solid ${t.colors.line}` }}>
              <b style={{ fontFamily: FONTS[t.fonts.display], fontWeight: t.fonts.displayWeight, fontStretch: t.fonts.stretch, textTransform: t.fonts.upper ? 'uppercase' : 'none' }}>{t.name}</b>
              <small style={{ color: t.colors.dim }}>{t.blurb}</small><i style={{ background: t.colors.accent }} /><i style={{ background: t.colors.support }} />
            </span>
            {theme === t.id && <span className="picked" style={{ background: t.colors.accent, color: t.colors.accentInk }}><Check size={14} /></span>}
          </button>
          {t.custom && theme === t.id && <span className="btn-line"><Button small onClick={edit}><Pencil size={13} /> Edit</Button><IconButton label={`Delete ${t.name}`} onClick={() => removeTheme(t.id)}><Trash2 size={14} /></IconButton></span>}
        </div>
      ))}
    </Radios>
  )
}

/** Themes that go by the hour, by focus and by profile. */
function AutoThemes() {
  const { autoTheme: a, customThemes, set, clock24 } = useSettings()
  const profiles = useLayout((s) => s.profiles)
  const put = (p: Partial<typeof a>) => set({ autoTheme: { ...a, ...p } })
  const all = [...THEMES, ...customThemes]
  const pick = (label: string, value: string, on: (id: string) => void, none: string) => <><Swatch colors={all.find((t) => t.id === value)?.colors} /><select aria-label={label} value={all.some((t) => t.id === value) ? value : ''} onChange={(e) => on(e.target.value)}><option value="">{none}</option>{all.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></>
  const hour = (label: string, value: number, on: (h: number) => void) => <select aria-label={label} value={value} onChange={(e) => on(+e.target.value)}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{timeOf(new Date(2026, 0, 1, h).getTime(), clock24)}</option>)}</select>
  return (
    <section className="auto-themes">
      <Row title="Change by itself" hint="A theme for the day, the night, focus or a profile. Picking one above switches this off."><Switch label="Change the theme by itself" on={a.on} set={(on) => put({ on })} /></Row>
      {a.on && <>
        <Row title="By day">{pick('Theme by day', a.day, (day) => put({ day }), 'The one I picked')}</Row>
        <Row title="At night">{pick('Theme at night', a.night, (night) => put({ night }), 'The one I picked')}</Row>
        <Row title="The day runs"><span className="auto-hours">{hour('Day starts at', a.from, (from) => put({ from }))} to {hour('Day ends at', a.to, (to) => put({ to }))}</span></Row>
        <Row title="While focusing">{pick('Theme while focusing', a.focus, (focus) => put({ focus }), 'No change')}</Row>
        {profiles.length > 1 && profiles.map((p) => <Row key={p.id} title={`In ${p.name}`}>{pick(`Theme in ${p.name}`, a.profiles[p.id] ?? '', (id) => { const { [p.id]: _, ...rest } = a.profiles; put({ profiles: id ? { ...rest, [p.id]: id } : rest }) }, 'No change')}</Row>)}
      </>}
    </section>
  )
}

const NAMES: [keyof Theme['colors'], string][] = [['bg', 'Background'], ['bg2', 'Background, second'], ['surface', 'Cards'], ['ink', 'Text'], ['dim', 'Quiet text'], ['line', 'Lines'], ['accent', 'Lamp'], ['accentInk', 'Text on lamp'], ['support', 'Second color']]

function Edit() {
  const { customThemes, saveTheme } = useSettings()
  const theme = useThemeId()
  const t = findTheme(theme, customThemes)
  // Editing a built-in theme makes a copy, so the originals are always there to go back to.
  const put = (patch: Partial<Theme>) => saveTheme({ ...t, ...patch, ...(t.custom ? {} : { id: `my-${uid()}`, name: `My ${t.name}`, blurb: `From ${t.name}` }) })
  const low = ratio(t.colors.ink, t.colors.surface) < 4.5 ? 'Text on cards is hard to read.' : ratio(t.colors.accentInk, t.colors.accent) < 4.5 ? 'Text on the lamp color is hard to read.' : ratio(t.colors.dim, t.colors.surface) < 4.5 ? 'Quiet text on cards is hard to read.' : null
  return (
    <div className="theme-edit">
      <ThemePeek />
      {t.custom ? <Row title="Name"><input value={t.name} aria-label="Theme name" maxLength={30} onChange={(e) => put({ name: e.target.value })} /></Row> : <p className="fine">Change anything and Pharos saves it as your own copy of {t.name}.</p>}
      {low && <p className="warn">{low}</p>}
      <div className="color-grid">{NAMES.map(([k, n]) => <label key={k}><input type="color" value={t.colors[k]} onChange={(e) => put({ colors: { ...t.colors, [k]: e.target.value } })} /><span>{n}</span></label>)}</div>
      <Row title="Dark theme"><Switch label="Dark theme" on={t.dark} set={(dark) => put({ dark })} /></Row>
      <Row title="Card style"><select aria-label="Card style" value={t.look} onChange={(e) => put({ look: e.target.value as LookId })}>{Object.entries(LOOKS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Row>
      <Row title="Headline font"><select aria-label="Headline font" value={t.fonts.display} onChange={(e) => put({ fonts: { ...t.fonts, display: e.target.value } })}>{Object.keys(FONTS).map((f) => <option key={f}>{f}</option>)}</select></Row>
      <Row title="Text font"><select aria-label="Text font" value={t.fonts.body} onChange={(e) => put({ fonts: { ...t.fonts, body: e.target.value } })}>{Object.keys(FONTS).map((f) => <option key={f}>{f}</option>)}</select></Row>
      {([['Headline weight', t.fonts.displayWeight, 300, 900, 50, (v) => put({ fonts: { ...t.fonts, displayWeight: v } })], ['Card fill', t.opacity, 0.1, 1, 0.02, (v) => put({ opacity: v })], ['Blur', t.blur, 0, 40, 1, (v) => put({ blur: v })], ['Glow', t.glow, 0, 1, 0.05, (v) => put({ glow: v })], ['Corners', t.radius, 0, 40, 1, (v) => put({ radius: v })], ['Border', t.border, 0, 4, 1, (v) => put({ border: v })], ['Spacing', t.density, 0.8, 1.3, 0.01, (v) => put({ density: v })], ['Movement', t.motion, 0, 1.5, 0.05, (v) => put({ motion: v })]] as [string, number, number, number, number, (v: number) => void][])
        .map(([n, v, a, b, st, on]) => <Row key={n} title={n}><Slider label={n} value={v} min={a} max={b} step={st} set={on} show={(x) => String(+x.toFixed(2))} /></Row>)}
      <Button small onClick={() => saveTheme({ ...t, id: `my-${uid()}`, name: `${t.name} copy` })}><Copy size={13} /> Save as a new theme</Button>
    </div>
  )
}

function Backdrop() {
  const s = useSettings()
  const kindOf = (k: string) => (k === 'Scene' ? (s.depth === '2d' ? 'Pixel scene' : '3D scene') : k === 'Shader' && s.depth === '2d' ? 'Pixel pattern' : k)
  const theme = findTheme(useThemeId(), s.customThemes)
  const now = s.background ?? theme.background
  const own = s.background === 'gradient' ? s.gradient : { from: theme.colors.bg, to: theme.colors.bg2, angle: 168 }
  const blend = (p: Partial<typeof own>) => s.set({ background: 'gradient', gradient: { ...own, ...p } })
  const choose = async (id: BackgroundId) => {
    if (id === 'image' || id === 'video') {
      const [f] = await pickFile(id === 'image' ? 'image/*' : 'video/mp4,video/webm')
      if (!f) return
      if (f.size > 200e6) { toast('Pick a file under 200 MB.', 'bad'); return }
      try { await putMedia(id, f) } catch { toast('There was no room to keep that file.', 'bad'); return }
      s.set({ background: null })
    }
    s.set({ background: id })
  }
  return (
    <>
      <Radios manual className="bg-grid" label="Background">{BGS.map((b) => <button key={b.id} type="button" role="radio" aria-checked={now === b.id} data-bg={b.id} onClick={() => void choose(b.id)}><b>{b.name}</b><small>{kindOf(b.kind)}</small></button>)}</Radios>
      {s.background && <Button small onClick={() => s.set({ background: null })}>Use the theme's own</Button>}
      <Row title="Dim it" peek={<BackPeek {...own} dim={s.backgroundDim} still={now === 'gradient' || now === 'none'} />}><Slider label="Dim the background" min={0} max={0.8} step={0.05} value={s.backgroundDim} set={(backgroundDim) => s.set({ backgroundDim })} show={(v) => `${Math.round(v * 100)}%`} /></Row>
      {now === 'gradient' && <><Row title="From"><input type="color" aria-label="Gradient from" value={own.from} onChange={(e) => blend({ from: e.target.value })} /></Row><Row title="To"><input type="color" aria-label="Gradient to" value={own.to} onChange={(e) => blend({ to: e.target.value })} /></Row><Row title="Angle"><Slider label="Gradient angle" min={0} max={360} step={5} value={own.angle} set={(angle) => blend({ angle })} /></Row></>}
      <WorldPeek />
      <WorldSwitches now={now} />
    </>
  )
}

export function BuddyPick({ short }: { short?: boolean }) {
  const { buddy, depth, set } = useSettings()
  const put = (p: Partial<typeof buddy>) => set({ buddy: { ...buddy, ...p } })
  return (
    <>
      <Row title="Buddy" hint="Brings your signals in person. Drag it anywhere along the bottom."><Switch label="Buddy" on={buddy.on} set={(on) => put({ on })} /></Row>
      <Radios className="buddy-grid" label="Buddy">{BUDDIES.map((b) => <button key={b.id} type="button" role="radio" aria-checked={buddy.id === b.id} className={cx(!buddy.on && 'off')} onClick={() => put({ id: b.id as BuddyId, on: true })}><img className={cx(depth === '2d' && 'pixels')} src={`./buddies/${b.id}${depth === '2d' ? '.2d.png' : '.webp'}`} alt="" width={72} height={72} loading="lazy" /><b>{b.name}</b><em>{b.what}</em><small>{b.about}</small></button>)}</Radios>
      {!short && <><Row title="Size" peek={<SizePeek />}><Slider label="Buddy size" min={0.6} max={1.8} step={0.1} value={buddy.size} show={(v) => `${Math.round(v * 100)}%`} set={(size) => put({ size })} /></Row>
      <Button small onClick={cheer} disabled={!buddy.on}>Make it celebrate</Button>
      <BuddySettings /></>}
    </>
  )
}
