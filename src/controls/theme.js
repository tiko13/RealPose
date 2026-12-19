/** @type {string} */
export const theme = `
:host{display:block;width:100%;height:100%;color-scheme:dark;container-type:size;font:14px/1.45 "Segoe UI",system-ui,sans-serif;--bg:#151619;--pane:#1a1b1f;--soft:#24262c;--fg:#f1f2f6;--muted:#a3a6b0;--stroke:#303238;--accent:#ff9965;--tint:#402d27;--good:#81dabb;color:var(--fg);background:var(--bg);font-variant-numeric:tabular-nums}
*{box-sizing:border-box}
button,input,select{font:inherit;color:inherit;min-width:0;margin:0}
button,select{cursor:pointer;user-select:none;transition:background .12s,color .12s}
button,input:not([type=range],[type=checkbox],[type=file]),select{background:var(--soft);border:1px solid #393b43;border-radius:8px;min-height:34px;padding:5px 10px}
button{display:inline-flex;align-items:center;justify-content:center;gap:7px;line-height:1.15;font-size:13px;font-weight:550;white-space:nowrap}
button.plain{background:none;border-color:transparent;color:var(--muted)}
button.icon{padding:0;width:34px;min-height:34px;flex-shrink:0}
button:hover:enabled,select:hover:enabled{background:#32353d;color:white}
button.primary{color:#28180e;background:var(--accent);border:0;font-weight:650;padding-inline:16px}
button.primary:hover:enabled{background:#ffb18a;color:#27130b}
button[aria-pressed=true],button.on,button.on:hover:enabled{background:var(--tint);color:var(--accent)}
button.danger{color:#ff998b}
button:disabled,select:disabled,input:disabled,.disabled{cursor:default;opacity:.38}
:focus-visible{outline:2px solid #fda168;outline-offset:1px}
svg{display:block;width:18px;height:18px;flex-shrink:0}
[hidden]{display:none!important}
h1,h2,h3,p{margin:0}
h1,h2{font-size:20px;letter-spacing:-.55px;font-weight:600}
h3{font-size:14px;font-weight:600}
small,.small{font-size:12px;color:var(--muted)}
small svg{width:14px;height:14px}
label.check{font-size:13px;color:#c7c9cf;display:flex;align-items:center;gap:8px;cursor:pointer}
input[type=checkbox]{accent-color:var(--accent);width:15px;height:15px;flex-shrink:0}
input[type=number]{appearance:textfield;-moz-appearance:textfield;text-align:right}
input::-webkit-inner-spin-button{appearance:none}
.row{display:flex;align-items:center;gap:8px}
.wrap{flex-wrap:wrap}
.between{justify-content:space-between}
.fill{flex:1}
.stack{display:grid;gap:14px;min-width:0}
.divide{height:20px;border-left:1px solid var(--stroke);margin:0 4px}
.app{height:100%;display:grid;grid-template-areas:"bar bar" "stage inspector" "foot foot";grid-template-rows:62px minmax(0,1fr) 32px;grid-template-columns:1fr clamp(310px,26cqw,366px);overflow:hidden}
#drop{position:absolute;inset:10px;z-index:5;pointer-events:none;display:grid;place-items:center;background:#121316dc;border:2px dashed var(--accent);border-radius:14px;color:var(--accent);font-size:clamp(16px,3cqw,25px);font-weight:600}
header{grid-area:bar;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--stroke);padding:0 20px;gap:8px}
.logo{font-size:19px;font-weight:650;letter-spacing:-.7px;gap:10px}
.logo b{color:var(--accent);font-weight:550}
.logo svg{width:30px;height:30px;color:var(--accent)}
nav,.tabs{display:flex;gap:3px;border-radius:10px;background:#101114;padding:3px;border:1px solid #2b2d32}
nav button,.tabs button{flex:1;min-height:32px;padding:5px 14px}
.tabs button.on{background:#303239;color:white;box-shadow:0 1px 3px #0005}
aside{grid-area:inspector;min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;background:var(--pane);border-left:1px solid var(--stroke);scrollbar-width:thin;scrollbar-color:#484b53 transparent}
aside label:has(select){display:grid;gap:6px;color:var(--muted);font-size:13px}
aside select{color:var(--fg)}
section{padding:21px 22px;display:grid;gap:17px}
section+section,details.settings{border-top:1px solid var(--stroke)}
summary{cursor:pointer;color:var(--muted);font-size:13px;user-select:none}
summary:hover{color:white}
details.settings{padding:16px 22px}
details>div{margin-top:14px}
.badge,.tag{font-size:11px;line-height:1.3;font-weight:550;color:var(--good);background:#19352f;border-radius:20px;padding:5px 9px}
.warn{color:#ffc585;background:#402d20}
.tag{color:#bec0cc;background:#2c2d33;border-radius:4px;padding:2px 6px;font-family:monospace}
.axis{gap:7px}
.axis label{font-size:14px;font-weight:600}
.axis small{font-size:11px}
.axis .icon{min-height:28px;width:27px}
.axis svg{width:15px;height:15px}
.number{position:relative}
.number input[type=number]{padding:4px 18px 4px 4px;min-height:31px;width:79px;font-size:13px}
.number span{position:absolute;top:50%;right:7px;transform:translateY(-50%);pointer-events:none;color:var(--muted)}
input[type=range]{appearance:none;display:block;width:100%;height:22px;cursor:pointer;touch-action:none;background:linear-gradient(to right,#42454e var(--l),var(--accent) var(--l),var(--accent) var(--r),#42454e var(--r)) center/100% 4px no-repeat}
input[type=range]::-webkit-slider-thumb{appearance:none;background:var(--accent);border-radius:50%;width:14px;height:14px;box-shadow:0 0 0 2px var(--pane)}
input[type=range]::-moz-range-thumb{background:var(--accent);border-radius:50%;width:14px;height:14px;border:none}
.extents{color:#8f929d;font-size:11px;margin-top:-5px}
.group{gap:10px}
.group h3{color:var(--muted)}
.preset{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.preset button{font-size:12px;padding:4px}
.tip{display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:1.6;color:var(--muted)}
.tip svg{color:var(--accent);margin-top:2px;width:16px;height:16px}
.stage{grid-area:stage;position:relative;min-width:0;min-height:0;overflow:hidden;background:#101114;isolation:isolate}
canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none}
canvas:focus-visible{outline-offset:-3px}
.float{position:absolute;background:#1a1b20f7;border:1px solid #383a42;box-shadow:0 3px 14px #0003;border-radius:11px;padding:3px;gap:1px}
option{background:var(--pane)}
.people{top:18px;left:18px;max-width:calc(100% - 160px)}
#people{display:flex;gap:2px;min-width:0;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;scrollbar-color:#555861 transparent}
#people button{flex:none}
#people button:focus-visible{outline-offset:-2px}
#people [aria-selected=true]{color:var(--accent);background:var(--tint)}
#people:not(:empty){border-right:1px solid var(--stroke);padding-right:3px;margin-right:2px}
.view{top:18px;right:18px}
.zoom{bottom:18px;left:50%;transform:translateX(-50%)}
#scale{font-size:12px;text-align:center;min-width:52px;color:#d4d7df}
#toast{position:absolute;bottom:70px;left:50%;transform:translateX(-50%);padding:8px 14px;border-radius:9px;background:#262932;color:white;max-width:90%;width:max-content;font-size:13px;box-shadow:0 3px 12px #0004;pointer-events:none}
footer{grid-area:foot;border-top:1px solid var(--stroke);padding:0 18px;gap:18px!important;color:var(--muted);font-size:12px}
#status{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#meta{white-space:nowrap;font-size:11px}
kbd{font:11px "Segoe UI",sans-serif;border:1px solid #464953;border-radius:4px;padding:0 5px}
dialog{background:var(--pane);color:var(--fg);border:1px solid #3c3e46;border-radius:16px;width:min(410px,95vw);max-height:92dvh;overflow:auto;padding:21px;box-shadow:0 12px 64px #0008}
dialog::backdrop{background:#06080c99;backdrop-filter:blur(3px)}
dialog p{font-size:13px;color:var(--muted)}
dialog .fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
dialog label{font-size:12px;color:#c7c9cf;display:grid;gap:5px}
dialog .choice{justify-content:flex-start;text-align:left;white-space:normal;gap:14px;padding:12px}
dialog .choice svg{color:var(--accent)}
dialog .choice small{display:block;font-weight:400;margin-top:6px}
dialog canvas{height:172px;border-radius:8px;background:#101114}
dialog:has(#mixer){width:min(640px,96vw)}
dialog:has(#mixer) .stack{grid-template-columns:minmax(0,1fr)}
#mixer,#saveMix{min-width:0;overflow-wrap:anywhere}
#mixer{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;align-items:center}
#mixer canvas{height:auto;background:none}
#mixer select{width:100%;color:var(--fg)}
#mixer .fill,#mixer label{min-width:0}
#mixer .row{align-items:flex-end}
#mixer .layers{gap:9px;border-top:1px solid var(--stroke);padding-top:12px}
#mixInfo{min-height:36px}
#saveMix summary{color:var(--accent)}
@media(max-width:560px){
 dialog:has(#mixer){padding:14px}
 #mixer{grid-template-columns:100%;gap:12px}
 #mixer canvas{height:145px;width:auto;justify-self:center}
 dialog:has(#mixer) .layers{grid-template-columns:repeat(2,minmax(0,1fr))}
}
#error{color:#ffb59b;overflow-wrap:anywhere}
@container(max-width:980px){
  header{padding:0 12px}.logo span{display:none}
  .people,.view{top:10px}.people{left:10px}.view{right:10px}
  nav button{padding:4px 10px}
}
@container(max-width:795px){
 .hide-narrow{display:none!important}
 header .library span{display:none}
 header .library{padding:4px 6px}
 header button{padding:5px 8px}header .primary{padding-inline:10px}
 .app{grid-template-columns:1fr 290px}
 section,details.settings{padding:15px}
 footer{padding:0 10px}
}
@container(max-width:695px){
 .app{grid-template-areas:"bar" "stage" "inspector" "foot";grid-template-columns:100%;grid-template-rows:52px minmax(0,1fr) min(42cqh,370px) 28px}
 aside{border:0;border-top:1px solid var(--stroke)}
 header{padding:0 8px}
 header .row{gap:2px}
 nav button{padding:4px 8px}
 .zoom{bottom:8px}
 .people,.view{top:7px}
 .people{left:7px}.view{right:7px}
 section{gap:10px;padding:12px 16px}
 .axis{gap:3px}
 .axis small{display:none}
 .tip{font-size:12px}
 h2{font-size:17px}
 .float button.icon{width:30px;min-height:30px}
 .people{max-width:calc(100% - 122px)}
 #people button{min-height:30px;font-size:12px;padding:4px 8px}
}
@container(max-width:680px){
 .logo,nav button span,.export-label,#meta{display:none}
 nav button{padding:4px 7px}
}
@container(max-width:370px){
 nav{gap:0}nav button{padding:4px 6px}
 header,header .row{gap:0}
 header{padding:0 3px}
 header .icon{width:30px!important}
 header .library{padding:4px}
 .float button.icon{width:28px}
}
`
