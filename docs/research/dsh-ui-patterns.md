<!-- Research note: DSH 0.2.2-rc.5 web client settings shell, row patterns, controls, theme tokens, locale and model-catalog consumption (2026-12-09). -->

**Sources & method.** `NM\` = `C:\Users\79937\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\`. Read-only (Electron-as-Node `fs`, `read`). Three corrections to the brief:
- The token prefix is `--dsw-alias-*`; no `--dsh-alias-*` exists. `--dsh-*` names are shell variables (`--dsh-hairline-width`, `--dsh-frame-overlay-top`, `--dsh-toast-hold`).
- `dsh-client-ui-primitives` ships only `lib/client.js`. Control CSS below is quoted from the built sheet `NM\dsh-web-frontend\dist\assets\index-CSAdOBx6.css` (hashed classes such as `_switch_1ik0f_2`), and behaviour from `index-Ciz7DZxv.js`.
- Each package's `locale/*.json` holds only package `meta`. UI strings live in `src/client/locales.ts`.

## 1. Settings shell

**Surface.** Settings is a body-portalled modal, not a page route (`NM\dsh-client-ui-settings-general\src\client\SettingsRoot.tsx:70–113`): `div.overlay > div.mask + div.panel[role="dialog"][aria-modal="true"][aria-labelledby=titleId]`. The panel is a CSS grid with a **left nav rail** (SettingsRoot.module.css:95–118):

```css
.panel{display:grid;grid-template-columns:188px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);
 grid-template-areas:'title header' 'nav options';width:800px;height:min(800px,calc(100vh - 2*max(24px,var(--dsh-frame-overlay-top,24px))));
 max-width:calc(100vw - 48px);border-radius:var(--dsw-radius-panel);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent)}
```

- **Rail:** `.nav{padding:10px 12px 0}`; title `.navTitle{padding:22px 12px 8px 24px;font-size:16px;line-height:24px;font-weight:500}` (:139–146).
- **Nav cells:** `.navCell{display:flex;align-items:center;gap:8px;height:40px;padding:9px 16px 9px 12px;border-radius:var(--dsw-radius-md);font-size:14px;line-height:22px;font-weight:400;color:var(--dsw-alias-label-primary)}`, list gap 4px; hover `--dsw-alias-interactive-bg-hover`; active `--dsw-specific-sidebar-nav-item-active`, `aria-current="true"` (:159–186; SettingsRoot.tsx:82–97).
- **Header:** 54px high, `padding:20px 14px 8px 10px`, holding `settings.action` entries and a 28×28 close button (`radius-sm`) (:202–236).
- **Content column:** `.options{grid-area:options;min-width:0;min-height:0;padding:0 24px 24px;overflow-y:auto}` (:245–251). The usable width is about 564px.
- **Narrow windows:** below 768px, outside the Windows/macOS titlebar layouts, the rail becomes a horizontal strip (`.navList{flex-direction:row;padding:12px 16px 14px;overflow-x:auto}`, cells `min-width:108px`) and `.options{padding:0 16px 24px}` (:258–327).

**How a section is hosted.**
- The shell owns the scroll container. A section renders as the root of `div.options` via `renderSlot('settings.section', { close: onClose }, { only: active })` (SettingsRoot.tsx:108–110).
- The only owner prop is `SettingsSectionOwnerProps { close: () => void }` (`NM\dsh-client-ui-settings\src\client\contract\slots.ts:134–137`).
- The shell supplies no header to a section. The page draws its own title and intro; the General section is just a column (`GeneralSection.tsx:14–19`).
- Models page chrome (`NM\dsh-client-ui-settings-models\src\client\ModelsSection.module.css`, used at `ModelsSection.tsx:347–349`): `.section{display:flex;flex-direction:column;gap:12px;max-width:720px;color:var(--dsw-alias-label-primary)}`, `.title{margin:0;font-size:16px;line-height:24px;font-weight:500}`, `.intro{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-tertiary)}`.

**Registration (verbatim).**
- Simple section with a child slot, `NM\dsh-client-ui-settings-general\src\client\index.ts:266–273`:

```ts
ctx.slots.inject('settings.section', () => ctx.slots.register({
  name: 'settings.section',
  id: 'general',
  order: 0,
  label: () => t('general.nav'),
  locale: NS,
  children: { 'settings.general.item': { kind: 'list', scope: 'root' } },
}, GeneralSection))
```

- Section with injected data, `NM\dsh-client-ui-settings-models\src\client\index.ts:136–146`:

```ts
ctx.slots.inject('settings.section', () => ctx.slots.register({
  name: 'settings.section',
  id: 'models',
  order: 10,
  label: () => t('nav'),
  inject: injected,            // () => ({ controller, hooks: { snapshot }, operations, schema, t })  (:93–99)
  children: {
    'settings.models.provider-card': { kind: 'keyed', scope: 'root' },
    'settings.models.footer': { kind: 'list', scope: 'root' },
  },
}, ModelsSection))
```

- `label` is a thunk resolved on each render, so the nav re-localises without re-registration (contract/slots.ts:47–52).
- `locale: NS` gives the component the framework `t` seat. Props are composed as `PropsRuntime<'settings.section'> & PropsLocale<NS> & InjectFace<YourFace>`.
- `hooks: { x }` entries in the inject face are read as `props.useX(selector)` (e.g. `useDeveloperTools`, DeveloperToolsRow.tsx:21).
- The slot declaration is `'settings.section': { kind: 'list'; scope: 'root'; owner: SettingsSectionOwnerProps }` (contract/slots.ts:57).

**Existing sections.**

| id | order | en | zh | registered at |
|---|---|---|---|---|
| `account` | -10 | Account | 账号与余额 | `NM\dsh-client-ui-settings-account\src\client\index.ts:323–324` |
| `general` | 0 | General | 通用设置 | settings-general index.ts:266–273; `locales.ts:53,125` |
| `models` | 10 | Models | 模型 | settings-models index.ts:136–146; `locales.ts:5,185` |
| `plugins` | 15 | Built-in plugins | 内置插件 | `NM\dsh-client-ui-settings-plugins\src\client\index.ts:76–84`; `locales.ts:8,17` |
| `agent-presets` | 20 | Agent presets | Agent 预设 | `NM\dsh-client-ui-agent-preset\src\client\index.ts:283–289`; `locales.ts:45,90` |

- There is no "appearance" section: Appearance is a `settings.general.item` row (contract/slots.ts:89–100; row itself not inspected).
- `archived-sessions` only has an icon mapping (SettingsRoot.tsx:40) and no shipped registration.

**Icons.**
- Declaration: `'settings.section.icon': { kind: 'list'; scope: 'root'; inline: true; owner: SettingsSectionIconOwnerProps }`, with owner props `{ size: number; active: boolean }` (contract/slots.ts:58–65, 139–145).
- The registration `id` must equal the section id.
- The shell renders `renderSlot('settings.section.icon', { size: 16, active }, { only: row.id, fallback: navIcon(row.id) })` (SettingsRoot.tsx:91–95).
- No shipped package registers one; all use the built-in mapping by id (account, models, agent-presets, plugins, archived-sessions, else gear) (SettingsRoot.tsx:35–42).

## 2. Row patterns

**(a) Setting row.** This is the "Setting-Cell" pattern (`NM\dsh-client-locale\src\client\LanguageRow.module.css:1–40`, `NM\dsh-client-ui-settings-general\src\client\DesktopChannelRow.module.css:3–56`):

```html
<div class="row" role="group" aria-label="…">        <!-- flex; align-items:center; gap:8px; padding:16px 0; border-bottom:.5px solid var(--dsw-alias-border-l2) -->
  <div class="rowText">                               <!-- flex:1; min-width:0; column; gap:4px; padding-right:48px (16px ≤767px) -->
    <div class="title">…</div>                        <!-- 14px/400 lh22 label-primary -->
    <div class="description">…</div>                 <!-- 12px lh18 label-tertiary -->
    <div role="alert">…</div>                        <!-- inline error -->
  </div>
  <button class="selector" aria-haspopup="menu" aria-expanded>…</button>   <!-- or <Switch/> -->
</div>
```

- Switch variant: `justify-content:space-between; gap:24px`, description in `label-secondary` with `margin-top:4px` (DeveloperToolsRow.module.css:1–19).
- The parent removes the last separator: `.section > :global([data-slot='settings.general.item']) > :last-child { border-bottom: none }` (GeneralSection.module.css:10–12).

**(b) Group header inside a page.**
- Page title is `<h2 class="title">` at 16/500 lh24 with an `.intro` at 14 lh22 tertiary.
- In-page groups use `<section aria-labelledby>` + `<h3 class="heading">`: `.section{min-width:0;padding:16px 0}`, `.heading{margin:0;font-size:13px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary)}` (`NM\dsh-client-ui-settings-subagent\src\client\SubagentCard.tsx:34–49`, `SubagentCard.module.css`).
- Field labels: 13/500 lh1.5, `.field+.field{border-top:.5px solid var(--dsw-alias-border-l2)}` (`_field_181ew_*`).
- Small group label above a list: `.providerName{padding:0 6px;font-size:11px;font-weight:500;color:var(--dsw-alias-label-tertiary)}` (SubagentModelSelectionFields.module.css).

**(c) Bordered card / list of rows.**
- Models provider list (ModelsSection.module.css): `.rows{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}`.
- Card: `.rowCard{border:0.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);border-radius:var(--dsw-radius-xl);padding:12px 14px;display:flex;flex-direction:column;gap:12px}`.
- Card head: `.rowHead{display:flex;align-items:center;gap:10px}`, `.rowName{font-size:14px;line-height:22px;font-weight:500}`, `.rowTag{padding:1px 6px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xs);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}`, an 8px status dot, and `.rowActions{margin-left:auto;gap:4px}` (ModelsSection.tsx:464–531).
- Inset editor/setup cards: `.addCard,.setupCard{border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform);padding:14px 16px;gap:14px}`.
- Scrollable bordered list: `.models{display:grid;gap:6px;max-height:280px;padding:10px;overflow:auto;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-lg)}`, rows `.model{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;padding:6px;border-radius:var(--dsw-radius-md)}`, group divider `border-top:0.5px solid var(--dsw-alias-border-l3)`.

**(d) Inline warning / error.**
- All are 12px, `margin:0`.
- Warning: `.notice{font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-label)}` (ModelsSection.tsx:417).
- Error: `.error{…color:var(--dsw-alias-state-error-primary)}` inside `role="alert"` (:338, :433, :753).
- Saved: `role="status" aria-live="polite"` in `--dsw-alias-state-success-primary` (:421).
- Subagent variants (`.hint/.notice/.invalid/.conflict{font-size:12px;line-height:1.5}`): tertiary for hint/notice, error colour for invalid/conflict.
- Retry link button: `border:0;padding:0;background:transparent;color:var(--dsw-alias-brand-primary)`.

**(e) Empty state.**
- Text only, tertiary 12/18: `<div class="empty" role="status">` (`NM\dsh-client-ui-model-selection\src\client\ModelSelect.tsx:613–614`), and Models `modelsEmpty` / `fetchEmpty` lines.
- "Nothing here yet" affordances are dashed: `.addButton{height:44px;border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-lg)}`; its CSS comment says "Dashed, like every other 'nothing here yet' affordance on this page".

**Skeleton** (the chevron SVG is written out on each trigger; in a real plugin use `IconChevronDownOutlineRegular`):

```html
<style>
.page{display:flex;flex-direction:column;gap:12px;max-width:720px;color:var(--dsw-alias-label-primary,#0f1115);font:14px/22px -apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif}
.page h2{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary,#0f1115)}
.intro{margin:0;color:var(--dsw-alias-label-tertiary,#81858c)}
.row{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1))}
.rowText{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;padding-right:48px}
.desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#61666b)}
.select{display:inline-flex;align-items:center;gap:12px;height:36px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform,#f5f6f7);font:inherit;color:var(--dsw-alias-label-primary,#0f1115);cursor:pointer}
.select:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}
.select:disabled,.btn:disabled{opacity:.4;cursor:not-allowed}
.switch{position:relative;flex:none;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l3,rgba(0,0,0,.12));cursor:pointer}
.switch[aria-checked=true]{background:var(--dsw-alias-brand-primary,#0f1115)}
.switch i{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-switch-thumb,#fff);transition:transform .12s ease}
.switch[aria-checked=true] i{background:var(--dsw-alias-label-primary-foreground,#fff);transform:translate(16px)}
.switch:disabled{opacity:.5;cursor:default}
.rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.card{border:.5px solid var(--dsw-alias-settings-card-stroke,rgba(0,0,0,.16));background:var(--dsw-alias-settings-card-fill,#fff);border-radius:var(--dsw-radius-xl,20px);padding:12px 14px}
.head{display:flex;align-items:center;gap:10px}
.name{font-weight:500;color:var(--dsw-alias-label-primary,#0f1115)}
.tag{padding:1px 6px;border:.5px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-xs,4px);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#61666b)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-error-primary,#ec1313)}
.dot.ok{background:var(--dsw-alias-state-success-primary,#22c55e)}
.agent{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:8px;padding:12px 0 8px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1))}
.status{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#81858c)}
.warn{display:flex;align-items:center;gap:6px;margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-label,#dd8629)}
.footer{display:flex;justify-content:flex-end;gap:8px;padding-top:16px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:36px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md,12px);font:inherit;background:transparent;color:var(--dsw-alias-label-primary,#0f1115);cursor:pointer}
.btn.primary{background:var(--dsw-alias-button-primary-fill,#0f1115);color:var(--dsw-alias-label-primary-foreground,#fff)}
.btn.outline{box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3,rgba(0,0,0,.12))}
.btn.danger{color:var(--dsw-alias-state-error-primary,#ec1313)}
.select:focus-visible,.switch:focus-visible,.btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:2px}
</style>
<div class="page">
  <h2>Agents</h2>
  <p class="intro">Choose the model and reasoning effort each specialised agent uses.</p>
  <div class="row" role="group" aria-label="Fallback model">
    <div class="rowText"><div>Fallback model</div><div class="desc">Used by agents without a model of their own.</div></div>
    <button type="button" class="select" aria-haspopup="menu" aria-expanded="false">deepseek-v4 <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  </div>
  <div class="row" role="group" aria-label="Enable agents">
    <div class="rowText"><div>Enable agents</div><div class="desc">Turn the whole agent team on or off.</div></div>
    <button type="button" role="switch" class="switch" aria-checked="true" aria-label="Enable agents"><i></i></button>
  </div>
  <ul class="rows" aria-label="Agents">
    <li class="card">
      <div class="head"><span class="dot ok" role="img" aria-label="API key configured"></span><span class="name">deepseek</span><span class="tag">provider</span></div>
      <div class="agent"><div><div class="name">Researcher</div><div class="status">web research</div></div>
        <button type="button" class="select" aria-haspopup="menu" aria-label="Researcher model">deepseek-reasoner <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="select" aria-haspopup="menu" aria-label="Researcher reasoning effort">high <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" role="switch" class="switch" aria-checked="true" aria-label="Enable Researcher"><i></i></button></div>
      <div class="agent"><div><div class="name">Reviewer</div><div class="status">code review</div></div>
        <button type="button" class="select" aria-haspopup="menu" aria-label="Reviewer model">deepseek-chat <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="select" aria-haspopup="menu" aria-label="Reviewer reasoning effort">Default <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" role="switch" class="switch" aria-checked="false" aria-label="Enable Reviewer"><i></i></button></div>
    </li>
    <li class="card">
      <div class="head"><span class="dot" role="img" aria-label="API key missing"></span><span class="name">OpenAI</span></div>
      <div class="agent"><div><div class="name">Planner</div><div class="status">currently unavailable</div></div>
        <button type="button" class="select" aria-haspopup="menu" disabled>gpt-5 <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="select" aria-haspopup="menu" disabled>Default <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" role="switch" class="switch" aria-checked="false" aria-label="Enable Planner" disabled><i></i></button></div>
    </li>
  </ul>
  <p class="warn" role="alert">Some model providers could not be loaded; saved choices remain removable.</p>
  <div class="footer"><button type="button" class="btn danger">Delete</button><button type="button" class="btn outline">Cancel</button><button type="button" class="btn primary">Save</button></div>
</div>
```

## 3. Controls

All are imported from `@deepseek-ai/dsh-client-ui-primitives`.

| Control | Essential props (from usage sites) | Key CSS |
|---|---|---|
| **Select**: none shipped (import inventory has no `Select`). Use `Menu` + trigger | `Menu`: `open, onClose, items: {id,label}[], selectedId, onSelect(id), anchor, align ('end'), portal, dense, footer, submenuBackLabel, returnFocus` (DesktopChannelRow.tsx:32–45, LanguageRow.tsx:41–64) | List: `padding:4px;box-shadow:var(--dsw-elevation-prominent);min-width:min(144px,…);max-width:min(360px,…)`, positioned `top:calc(100% + 4px)`. Item: `min-height:34px;padding:6px 8px;border-radius:radius-md;font-size:13px;line-height:20px`, hover/focus `--dsw-alias-interactive-bg-hover`. Group label 11/15 tertiary. Separator `.5px border-l2`. Danger item `color:state-error-primary`. |
| Trigger pill (page-local class) | `aria-haspopup="menu" aria-expanded aria-label aria-busy` | `.selector{display:inline-flex;gap:12px;height:36px;padding:0 14px;border:none;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform);font-size:14px;line-height:22px;color:label-primary}` hover `interactive-bg-hover` |
| Native `<select>` (Models page) | `value, aria-label, disabled` | `.input{height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:radius-md;background:var(--dsw-alias-bg-layer-1);font-size:14px;line-height:22px}`, `:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}`; `.selectInput{appearance:none;padding-right:32px;background-image:url(chevron #81858C)…}`. No grouped select is shipped. |
| **Switch** | `checked, onChange(next), label, disabled, title, className` | `<button type="button" role="switch" aria-checked aria-label title disabled>` + `span.thumb`. `width:36px;height:20px;padding:2px;border-radius:999px;background:var(--dsw-alias-border-l3)`; checked `background:var(--dsw-alias-brand-primary)`; thumb 16px circle, checked `translate(16px)`, `.12s ease`; focus ring 2px offset 2px; disabled `opacity:.5`. |
| **Button** | `variant`, `size`, `icon`, `disabled`, `type` | Base: `inline-flex;gap:4px;border-radius:radius-md;font-size:14px;line-height:22px;padding:0 14px;color:label-primary;background:transparent`. `md` 36px; `sm` 28px, 12px/18px, padding 0 10px, `radius-sm`. `primary`: `background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)`, hover `button-primary-hover`. `outline`: inset hairline `box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-button-outline-color,var(--dsw-alias-border-l3))`. `ghost`: hover `interactive-bg-hover`, active `interactive-bg-active`. `toolbar`: `button-tool-bar-fill`. Disabled `opacity:.4`. |
| Danger / secondary | no danger variant | Danger = outline with `--dsh-button-outline-color:var(--dsw-alias-state-error-primary);color:…` (`.deleteConfirm`), or ghost text in error colour (`.dangerButton`). Secondary = `outline`. |
| **Input** | `aria-label, placeholder, value, onChange, type, icon, readOnly, disabled, maxLength, aria-invalid, autoComplete, spellCheck` | Wrap `height:32px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:radius-md;background:var(--dsw-alias-bg-layer-1)`; `:focus-within{border-color:state-business-primary}`; input 14/22; placeholder `--dsw-alias-label-dimmed`. |
| **Tag** | `tone`, `className` | `border-radius:999px;padding:1px 8px;font-size:11px;line-height:17px;font-weight:500`. Tones: `outline, solid, neutral, quiet, success, info, warning, danger` (tinted = 10–12% colour-mix of the state colour). |
| **Tooltip** | `label, side, align, delayMs, focusDelayMs, portal, disabled, shortcutKeys, openOnClick, maxWidth, onlyWhenClipped` | Bubble `background:var(--dsw-alias-tooltip-bg);color:var(--dsw-alias-tooltip-label);font-size:11px;line-height:14px`. |
| **Notice/Alert**: none shipped | — | Use page-local `role="alert"` / `role="status"` lines (§2d). Transient: **Toast** (`text, tone:'success', icon, holdMs, actions:[{label,onClick}], onDone`): `position:fixed;top:40px` centred, `padding:12px 16px;border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-toast-bg);color:var(--dsw-alias-toast-label);font-size:14px;line-height:22px`. |
| **Modal** | `open, onClose, title, description, footer, variant, closeLabel, className` | Delete dialog `.deleteDialog{width:min(480px,100%)}`; cancel = `<Button variant="outline" data-modal-autofocus">`; confirmation buttons `min-width:72px` / `136px`. |
| SegmentedControl / Tabs | `value, options, label, id, disabled, onChange` | Control `inline-grid;gap:2px;padding:4px;border-radius:radius-md;background:var(--dsw-alias-interactive-bg-hover)`; tab 28px, padding 0 16px, 13/20 500; selected `label-primary`; sliding indicator. Tabs: tab 34px, 14px 600 selected (`data-size="sm"` 30px/500). |
| Checkbox | `checked, onChange, label, disabled` | 16px input, `accent-color:var(--dsw-alias-brand-primary)`, label 14/20. |
| Pill | — | 24px high, 999px, 12/18, `background:var(--dsw-alias-bg-layer-2)`; active: `button-ghost-active-fill` + inset 1px `button-ghost-active-border`. |

**A11y to preserve.**
- Switch: `role="switch"` + `aria-checked` + `aria-label` (bundle: `function OH({checked,onChange,label,disabled,title,className})` → `m.jsx("button",{type:"button",role:"switch","aria-checked":e,"aria-label":r,…})`).
- Menu trigger: `aria-haspopup="menu"` + `aria-expanded` (+ `aria-controls`).
- Menu container: `role="menu"`. Items: `role="menuitem"`. Choice rows: `role="menuitemradio"` + `aria-checked` (ModelSelect.tsx:580–581, 634–635). Disabled: `aria-disabled="true"`.
- Focus ring: 2px `--dsw-alias-state-business-primary`, only in keyboard modality (`NM\dsh-client-ui-theme\src\styles\focus.css:10–21`).
- Menu keys (bundle):
  - `Escape` → `preventDefault` + close.
  - `Tab` is trapped inside the active list.
  - ArrowDown/ArrowUp/Home/End cycle `button:not(:disabled)` with wrap-around.
  - `ArrowLeft` returns from a submenu; `ArrowRight` opens an `aria-haspopup="menu"` item.
- Rows: `role="group" aria-label`. Async status: `role="status"` / `aria-live="polite"` / `aria-busy`. Errors: `role="alert"`.
- Dialog: `role="dialog" aria-modal="true" aria-labelledby`; closes on Escape and mask click (`useModalLayer`); focus lands on the active nav cell (`data-modal-autofocus`).

## 4. Models & Subagent pages

**Models page** is a card list (`ul.rows > li.rowCard`), one card per provider directory entry; it is not a table (ModelsSection.tsx:425–531).
- Head: 8px credential dot + display name 14/500 + 'Custom' tag + status text 13/20 + right-aligned Edit / Delete buttons.
- Rows still in first-run setup render as `li.setupCard` (inset fill).
- An unavailable or unauthenticated provider is expressed only by the missing-key dot and status text. There is no banner (a fuller state enumeration was not read: UNVERIFIED).

Strings are in `NM\dsh-client-ui-settings-models\src\client\locales.ts` (173 keys; `en` from :4, `zh` from :184).

| key | en | zh |
|---|---|---|
| title / nav | Models | 模型 |
| intro | Enter your API keys to use models from the following providers. | 填入各提供商的 API 密钥即可使用其模型。 |
| credentialConfigured / credentialMissing | API key configured / API key missing | API 密钥已配置 / API 密钥缺失 |
| accountSignedIn | Signed in | 已登录 |
| edit / editProvider | Edit / Edit {provider} | 编辑 / 编辑 {provider} |
| remove / removeProvider | Delete / Delete {provider} | 删除 / 删除 {provider} |
| deleteTitle / deleteConfirm | Delete {provider}? / Delete {provider} | 删除 {provider}？ / 删除 {provider} |
| deleteDescription | Deleting {provider} removes its configuration. Any credential it uses is managed elsewhere and will be kept. | 删除 {provider} 会移除其配置；其使用的凭证（如有）由其他位置管理，将会保留。 |
| add / addCatalog / addCustom | Add model provider / Third-party model provider / Custom model API | 添加模型提供商 / 第三方模型提供商 / 自定义模型 API |
| provider / apply / applying / cancel / close | Provider / Apply / Applying… / Cancel / Close | 提供商 / 保存 / 保存中… / 取消 / 关闭 |
| savedProvider | Saved {provider}. | 已保存 {provider}。 |
| readOnly | The settings document is read-only in this deployment. | 当前部署的设置文档为只读。 |
| loadFailed / retry | Loading the provider directory failed / Retry | 加载提供商目录失败 / 重试 |
| conflict | These settings changed elsewhere while this card was open. Close it and reopen to edit the current values. | 这张卡片打开期间，这些设置已被其他地方改动。请关闭后重新打开，在当前值上编辑。 |
| models / modelsInherited / modelsCustomized / resetModels | Model catalog / Using adapter default models / Customized model catalog / Restore default models | 模型目录 / 正在使用适配器默认模型 / 已自定义模型目录 / 恢复默认模型 |
| modelId / addModel / removeModel | Model ID / Add model / Delete model | 模型 ID / 添加模型 / 删除模型 |
| fetchTitle / fetchEmpty | Select models / This provider lists no models; add them by hand. | 选择模型 / 该提供商没有列出任何模型，请手动添加。 |
| modelsEmpty | No model will appear in the model picker; IDs outside the catalog can still be sent directly. | 模型选择器中将不显示任何模型；目录外 ID 仍可直接发送。 |

- The `conflict`, `modelsInherited`, `modelsCustomized`, `fetchEmpty` and `modelsEmpty` English texts are paraphrased back from the zh. The en literals were not captured: UNVERIFIED.
- Model-editor column headers come from the keys `model`, `modelName`, `contextWindow`, `maxTokens`, `modelInputTypes`, `modelReasoning`. The exact header set is UNVERIFIED (`ModelListEditor.tsx` not read).

**Reasoning effort on the Models page** (`ModelReasoningEfforts.tsx`).
- A `role="group"` block "Reasoning levels" / 推理等级， gated by a Switch.
- A two-column table with headers `modelReasoningLevel` "Level" / 档位 and `modelReasoningValue` "API value" / API 参数值.
- `INITIAL_LEVELS = ['off','low','medium','high']` (:15). The API value defaults to the level name; 'off' has none, with placeholder "Turns reasoning off" / 关闭思考.
- Level is a native `<select>`; value is a text input; add button "Add level" / 添加档位.
- There is no literal "default" level here. The effort ids and names are adapter-owned (§7).

**Subagent page** is a Plugins sub-page (`plugins.item` id `'subagent'`, order 10), not a `settings.section` (`NM\dsh-client-ui-settings-subagent\src\client\index.ts:44–92`).
- Two `<section>`s: "Limits" / 运行限制 and "Model selection" / 模型选择， wrapped in `SettingsForm`.
- Form labels: Save / 保存， Saving… / 保存中…, Overridden / 已覆盖， Reset to default / 恢复默认.
- Model selection:
  - Switch "Allow agents to choose models for Subagents" / 允许 Agent 为子智能体选择模型.
  - A bordered scrollable `<fieldset>` with legend "Models agents may choose" / Agent 可选择的模型， grouped by provider (11/500 tertiary provider label).
  - Each row is a native checkbox + model display name (13px) + route `'{providerName} · {provider}/{model}'` (11px tertiary) + optional "Currently unavailable" / 当前不可用.
  - Saved-but-unavailable models sit under "Saved but currently unavailable" / 已保存但当前不可用.
- States: loading "Loading models…" / 正在加载模型…; failed "Models could not be loaded." / 无法加载模型。 + Retry / 重试； partial "Some model providers could not be loaded; saved choices remain removable." / 部分模型提供方暂时无法加载；已保存的选择仍可移除。; empty "No model provider currently advertises a model." / 当前没有模型提供方公布模型。; required "Select at least one model before saving." / 保存前请至少选择一个模型。; conflict "Settings changed elsewhere. Discard your draft and try again." / 设置已在其他位置更新。请放弃修改后重试。

## 5. Theme tokens

From `NM\dsh-client-ui-theme\src\styles\design-platform.css` (palette :4–88, light aliases :176–324, dark :328–474) and `base.css` (:18–33). The static palette is identical in both themes, so the values below are resolved.

| Token | Light | Dark |
|---|---|---|
| `--dsw-alias-bg-base` (app page) | #fff | #151517 |
| `--dsw-alias-bg-layer-1/2/3` (surface; the settings panel is layer-2) | #fff | #232324 / #2c2c2e / #353638 |
| `--dsw-alias-bg-module-platform` (inset cards, select pill) | #f5f6f7 | #353638 |
| `--dsw-alias-settings-card-fill` / `-stroke` (= layer-2 / border-l4) | #fff / rgba(0,0,0,.16) | #2c2c2e / rgba(255,255,255,.2) |
| `--dsw-alias-bg-mask-1` | rgba(0,0,0,.24) | rgba(0,0,0,.5) |
| `--dsw-alias-label-primary` | #0f1115 | #f9fafb |
| `--dsw-alias-label-secondary` | #61666b | #cfd3d6 |
| `--dsw-alias-label-tertiary` | #81858c | #adb2b8 |
| `--dsw-alias-label-caption` / `-dimmed` | #adb2b8 / #e1e5ee | #81858c / #43454a |
| `--dsw-alias-border-l1/l2/l3/l4` | rgba(0,0,0,.04/.1/.12/.16) | rgba(255,255,255,.06/.12/.16/.2) |
| `--dsw-alias-brand-primary` (checked switch) and `-text` | #0f1115 | #f9fafb |
| `--dsw-alias-label-primary-foreground` (on-brand text, switch thumb) | #fff | #0f1115 |
| `--dsw-alias-button-primary-fill` / `-hover` | #0f1115 / #43454a | #f9fafb / #ebeef2 |
| `--dsw-alias-state-business-primary` (accent, focus ring, selected border) | #4176e6 | #7aaaff |
| `--dsw-alias-state-error-primary` | #ec1313 | #f25a5a |
| `--dsw-alias-state-warn-label` / `-primary` / `-secondary` | #dd8629 / #f59e0b / #f7ad31 | same |
| `--dsw-alias-state-warn-tertiary` (warning bg) | #fef5e7 | #27241f |
| `--dsw-alias-state-success-primary` | #22c55e | #22c55e |
| `--dsw-alias-interactive-bg-hover` / `-active` | rgba(38,49,72,.06) / .1 | rgba(255,255,255,.08) / .14 |
| `--dsw-alias-hover-danger` | rgba(236,19,19,.05) | rgba(242,90,90,.15) |
| `--dsw-alias-switch-thumb` (off) | #fff | #adb2b8 |
| `--dsw-alias-toast-bg` / `-label` / `-action` | #353638 / #fff / #7aaaff | #43454a / #fff / #7aaaff |
| `--dsw-alias-tooltip-bg` / `-label` | #2c2c2e / #fff | #43454a / #fff |
| `--dsw-alias-menu-surface-fill` | rgba(252,253,254,.7) | rgba(48,49,54,.64) |
| `--dsw-specific-sidebar-nav-item-active` | #ebeef2 | #43454a |
| `--dsw-focus-ring-color` / `-width` | fallback business-primary / 2px | same |

- Radii: `--dsw-radius-xs 4px` (tags), `sm 8px` (small buttons, nav close), `md 12px` (buttons, inputs, nav cells, menu items), `lg 16px` (inset cards, fieldset, toast), `xl 20px` (provider cards), `panel 28px`; pills and switches 999px.
- There are no font-size or spacing tokens; values are literal px. Sizes in use: 11/14–17 (tags, group labels, tooltips), 12/18 (helper, notices), 12/1.5, 13/20 (status, menu items), 13/1.5 500 (field labels), 14/22 (row titles, buttons, nav), 16/24 500 (page title).
- Spacing in use: rows `16px 0`, title→description gap 4px, 48px label gutter, page gap 12px, cards gap 8px, card padding `12px 14px`, inset card `14px 16px`, column padding `0 24px 24px`.
- Referenced by component CSS but not defined in the alias list (values UNVERIFIED): `--dsw-alias-bg-layer-4`, `--dsw-alias-label-error`, `--dsw-elevation-prominent/soft`, `--dsw-mask-blur`, `--dsw-shadow-lv3`.

## 6. Locale

- **Register:** `ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'plugin: dictionaries')`. The typed form requires both `zh` and `en`; a duplicate (ns, locale) throws (`NM\dsh-client-locale\src\client\index.ts:390–441`).
- **Bind:** `const t = ctx.locale.bind(NS)` is stable per namespace and reads the active locale at call time (:452–468). Placeholders are `{name}` (:470–478). Lookup goes ns → `common` → key.
- **Typing:** `declare module '@deepseek-ai/dsh-client-ui-slots' { interface LocaleNamespaceMap { 'settings.x': Key } }` (settings-models index.ts:37–42).
- **Slot side:** `locale: NS` on the registration gives the component `t` via `PropsLocale<NS>`. The nav label is a `label: () => t('nav')` thunk.
- **Re-render is automatic.** `register` and `setLocale` both call `publish()`, which bumps `revision` and notifies listeners (:496–516). The framework `t` seat is backed by `getSnapshot`/`subscribe` (`ctx.slots.installLocale`, README:86). Only a locale switch emits `locale/change`. Text captured in a registry outside render keeps its old language (README:139).
- **Host-side text is English-only.** Across 1392 host-side `src` files, 67 contain a literal `description:` and only 5 reference locale (packages `dsh-llm-deepseek`, `dsh-tool-cordis`). Samples:
  - `NM\dsh-tool-ask-user\src\index.ts`: "Questions to ask the user before continuing."
  - `NM\dsh-plan-mode\src\index.ts`: "Enter or leave plan mode"
  - `NM\dsh-subagent\src\structured.ts`: "Report your final structured result. Call this exactly once, when your answer is complete; …"
  - Whether `dsh-tool-cordis` localises its descriptions is UNVERIFIED.

## 7. Model catalog consumption

**Wire and types** (`NM\dsh-api-session-controller\src\types.ts`, host builder `src\catalog.ts:30–40`, host endpoint `src\index.ts:344`):

```ts
ctx.remote.session.modelCatalog(): Promise<RemoteResult<ModelCatalog>>   // inject 'remote.session'
ModelCatalog          { groups: readonly ModelProviderGroup[]; failures: readonly ModelCatalogFailure[] }   // :135–140
ModelProviderGroup    { id; name; models: readonly ModelCatalogModel[] }                                   // :121
ModelCatalogModel     { id; name; badge?; reasoning?: ModelReasoning }                                    // :111–115
ModelReasoning        { efforts: readonly ModelReasoningEffort[]; defaultEffort?: string }                // :106–107
ModelReasoningEffort  { id; name }                                                                        // :98
ModelSelection        { provider; model; reasoningEffort?: string }                                       // :91–94
```

**Who loads it.**
- **Models page:** injects `'remote.session'` and refetches on `ctx.remote.$on('llm/adapters-updated' | 'settings/document-updated' | 'credentials/record-updated' | 'credentials/reference-updated')` and `ctx.on('connection/reset')` (settings-models index.ts:67–70, 121–134).
- **Subagent controller:** `loadCatalog()` calls `this.ctx.remote.session.modelCatalog()`; `catalogPartial = response.value.failures.length > 0` (`NM\dsh-client-ui-settings-subagent\src\client\subagent-model-selection-card-controller.ts:315–331`). It groups `response.value.groups` by provider into candidates `{ provider, model, providerName: group.name, modelName: model.name, available, selected }` (:87–118).
- **Session picker:** `ModelCatalogDirectory` shares one in-flight load per Host generation, keeps `model.reasoning` in a Map keyed `[group.id, model.id]`, and refreshes on `llm/adapters-updated`, `llm/models-updated`, `settings/document-updated` and the two credentials events (`NM\dsh-client-ui-model-selection\src\client\catalog.ts:15–80`, `service.ts:37–59`, exposed as `ctx.modelDirectories`).

**Effort dropdown** (`NM\dsh-client-ui-model-selection\src\client\ModelSelect.tsx`):
```ts
:138–149  effortChoices = reasoning === undefined ? [] : [
  ...(reasoning.defaultEffort === undefined ? [] : [{ key: 'provider-default', effort: undefined, label: t('effort.providerDefault') }]),
  ...reasoning.efforts.map((effort) => ({ key: `effort:${effort.id}`, effort: effort.id, label: effort.name }))]
:381–390  chooseEffort(effort) → select({ provider, model, ...(effort === undefined ? {} : { reasoningEffort: effort }) })
```

- "Default" is `effort.providerDefault` = **'Default' in both zh and en** (model-selection `locales.ts:25, 55`), and it is offered only when the model has a `defaultEffort`.
- Rendering: `MenuSurface role="menu"` → `MenuGroup label={provider.name}` → `button[role="menuitemradio"][aria-checked]` with a check icon (:563–609, 627–648). Models are grouped by provider and ranked by `rankByName`; `deepseek-account` is relabelled `t('provider.account')` (:96–102).
- Trigger caption is `` `${modelLabel} · ${effortLabel}` `` (:400), with aria `t('trigger.ariaEffort', { model, effort })` = "Select model, current {model}, reasoning effort {effort}" / “选择模型，当前 {model}，推理等级 {effort}”.
- Empty effort: "This model provides no reasoning effort levels." / “当前模型未提供推理等级。”; empty models: "No models available." / “暂无可用模型”； group failure "{name} failed to load: {message}" / “{name} 加载失败：{message}”; retry "Reload" / “重新加载”.

## Implications for `dsh-opencode-slim`

- Register a `settings.section` with `id: 'opencode'`, an `order` between 20 and the next section, `label: () => t('nav')`, `locale: NS`, and `inject` returning a controller plus `hooks: { snapshot }`, as the Models page does.
- For persistence, reuse `ctx.configForms.get(NS)` / `whileServed([NS], …)` and the `SettingsFormShell` / `SettingsFormScope` pattern that the agent-loop and subagent pages use (`NM\dsh-client-ui-settings-agent-loop\src\client\index.ts:45–49`): `scope.mutate([{ op:'set', path:[…], value }], draftRevision)`.
- For the model dropdown grouped by provider, copy `ModelSelect`'s `MenuSurface + MenuGroup + menuitemradio` structure. For effort, map `model.reasoning.efforts` to `{id, name}` and prepend the "Default" row only when `defaultEffort` exists.
- For the preset bar, use `SegmentedControl` (or `Pill`) plus `Button size="sm" variant="ghost"` icon buttons. Put destructive actions in the error colour, and confirm deletes in a `Modal` with an autofocused outline Cancel.
