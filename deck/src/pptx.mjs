// Builds deck/Measure-Twice.pptx with pptxgenjs as a structured deck (theme, layouts,
// placeholders, sections), embeds the real MP4 clips as autoplaying muted looping video,
// adds native error bars (Wilson CIs) to the results chart, and writes speaker notes.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";
import pptxgen from "pptxgenjs";
import { iconSvg, MARK } from "./icons.mjs";
import { script, notesFor } from "./content.mjs";
import { TYPE_INFO } from "./data.mjs";

const require = createRequire(import.meta.url);
const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));

const THEME = {
  name: "Measure Twice",
  headFontFace: "Arial",
  bodyFontFace: "Calibri",
  // Dark theme: "text" slots hold the light inks, "background" slots the near-blacks.
  colors: {
    dk1: "F4F4F5", lt1: "07080A", dk2: "A1A1AA", lt2: "0F1216",
    accent1: "FF5A1F", accent2: "22C55E", accent3: "EF4444", accent4: "F59E0B", accent5: "71717A", accent6: "262B35",
    hlink: "FF8A5C", folHlink: "FFB38F",
  },
};
const HEX = { ink: "F4F4F5", mute: "A1A1AA", dim: "71717A", card: "0F1216", card2: "13171D", line: "262B35", line2: "323846", acc: "FF5A1F", go: "22C55E", red: "EF4444", amber: "F59E0B", bar: "52525B", black: "000000" };
const MONO = "Courier New";
const W = 13.333, H = 7.5, MX = 0.72;

const px = (v) => v / 144; // design grid shared with the 1920x1080 HTML deck

async function pngData(svg, width, height) {
  const buf = await sharp(Buffer.from(svg)).resize(width, height).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}
const iconData = (name, color = "#FF5A1F") => pngData(iconSvg(name, { size: 256, color, stroke: 2 }), 256, 256);

async function bgImage(file, gx, gy) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
    <defs>
      <radialGradient id="g" cx="${gx}" cy="${gy}" r="0.55"><stop offset="0" stop-color="#FF5A1F" stop-opacity="0.16"/><stop offset="1" stop-color="#FF5A1F" stop-opacity="0"/></radialGradient>
      <radialGradient id="h" cx="0.08" cy="0.95" r="0.45"><stop offset="0" stop-color="#FFB020" stop-opacity="0.06"/><stop offset="1" stop-color="#FFB020" stop-opacity="0"/></radialGradient>
      <pattern id="p" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#ffffff" stroke-opacity="0.028"/></pattern>
      <radialGradient id="m" cx="0.5" cy="0.4" r="0.7"><stop offset="0.3" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
      <mask id="mk"><rect width="1920" height="1080" fill="url(#m)"/></mask>
    </defs>
    <rect width="1920" height="1080" fill="#07080A"/>
    <rect width="1920" height="1080" fill="url(#g)"/><rect width="1920" height="1080" fill="url(#h)"/>
    <rect width="1920" height="1080" fill="url(#p)" mask="url(#mk)"/></svg>`;
  await sharp(Buffer.from(svg)).png().toFile(file);
  return file;
}

// ---------- post-processing ----------
function timingXml(spids) {
  // ids in document order: 1 root · 2 mainSeq · 3 click-group par · 4 with-previous par · then calls · then media nodes
  let id = 4;
  const calls = spids.map((sp) => {
    const a = ++id, b = ++id;
    return `<p:par><p:cTn id="${a}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="withEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="${b}" dur="5042" fill="hold"/><p:tgtEl><p:spTgt spid="${sp}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>`;
  }).join("");
  const media = spids.map((sp) => `<p:video><p:cMediaNode vol="80000" mute="1"><p:cTn id="${++id}" repeatCount="indefinite" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${sp}"/></p:tgtEl></p:cMediaNode></p:video>`).join("");
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>`
    + `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>`
    + `<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>`
    + `<p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${calls}</p:childTnLst></p:cTn></p:par>`
    + `</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn>`
    + `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>`
    + `${media}</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}

async function postProcess(file, { errorBars }) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  // 1) theme colours + name (pptxgenjs writes Office's palette)
  const themePath = "ppt/theme/theme1.xml";
  let theme = await zip.file(themePath).async("string");
  const SLOTS = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  const scheme = `<a:clrScheme name="${THEME.name}">` + SLOTS.map((k) => `<a:${k}><a:srgbClr val="${THEME.colors[k]}"/></a:${k}>`).join("") + "</a:clrScheme>";
  theme = theme.replace(/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/, scheme).replace(/(<a:(?:theme|fontScheme)\b[^>]*?\bname=")[^"]*"/g, (_, h) => `${h}${THEME.name}"`);
  zip.file(themePath, theme);

  // 2) charts: crossesAt autoZero fix + custom error bars
  for (const name of Object.keys(zip.files).filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n))) {
    let xml = await zip.file(name).async("string");
    xml = xml.replace(/<c:crossesAt val="autoZero"\/>/g, '<c:crosses val="autoZero"/>');
    if (errorBars) {
      const lit = (arr) => `<c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${arr.length}"/>${arr.map((v, i) => `<c:pt idx="${i}"><c:v>${v.toFixed(4)}</c:v></c:pt>`).join("")}</c:numLit>`;
      const eb = `<c:errBars><c:errBarType val="both"/><c:errValType val="cust"/><c:noEndCap val="0"/><c:plus>${lit(errorBars.plus)}</c:plus><c:minus>${lit(errorBars.minus)}</c:minus><c:spPr><a:ln w="19050" cap="rnd"><a:solidFill><a:srgbClr val="E4E4E7"/></a:solidFill><a:round/></a:ln></c:spPr></c:errBars>`;
      xml = xml.replace(/(<c:ser>[\s\S]*?)(<c:cat>)/, (_, a, b) => a + eb + b);
    }
    zip.file(name, xml);
  }

  // 3) autoplay + loop + mute for every embedded video
  for (const name of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) {
    let xml = await zip.file(name).async("string");
    if (!xml.includes("<p:videoFile") && !xml.includes("a:videoFile")) continue;
    const spids = [];
    const re = /<p:pic>[\s\S]*?<\/p:pic>/g;
    let m;
    while ((m = re.exec(xml))) {
      if (/videoFile/.test(m[0])) {
        const id = /<p:cNvPr id="(\d+)"/.exec(m[0]);
        if (id) spids.push(id[1]);
      }
    }
    if (!spids.length || xml.includes("<p:timing>")) continue;
    const t = timingXml(spids);
    xml = xml.includes("<p:extLst>") && xml.lastIndexOf("<p:extLst>") > xml.lastIndexOf("</p:clrMapOvr>")
      ? xml.replace(/(<p:extLst>(?![\s\S]*<p:extLst>))/, t + "$1")
      : xml.replace("</p:sld>", t + "</p:sld>");
    zip.file(name, xml);
  }
  // Re-pack without folder entries (cloud services choke on them). [Content_Types].xml first.
  const outZip = new JSZip();
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort((x, y) => (x === "[Content_Types].xml" ? -1 : y === "[Content_Types].xml" ? 1 : 0));
  for (const n of names) outZip.file(n, await zip.file(n).async("uint8array"), { createFolders: false });
  fs.writeFileSync(file, await outZip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

export async function buildPptx(DECK, d) {
  const A = (p) => path.join(DECK, "assets", p);
  const TMP = path.join(DECK, "assets", "pptx");
  fs.mkdirSync(TMP, { recursive: true });
  const sc = script(d);
  const f = d.fmt.frac, P = d.fmt.pct;

  // derived images (from the real docs renders)
  const heroBoard = path.join(TMP, "hero_board.png");
  await sharp(A("img/hero.png")).extract({ left: 706, top: 108, width: 840, height: 492 }).png().toFile(heroBoard);
  const archCrop = path.join(TMP, "architecture_crop.png");
  await sharp(A("img/architecture.png")).extract({ left: 50, top: 140, width: 1500, height: 630 }).png().toFile(archCrop);
  const bgContent = await bgImage(path.join(TMP, "bg_content.png"), 0.82, 0.18);
  const bgTitle = await bgImage(path.join(TMP, "bg_title.png"), 0.74, 0.42);
  const markPng = await pngData(MARK, 256, 256);
  const vignette = path.join(TMP, "vignette.png");
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><radialGradient id="v" cx="0.5" cy="0.48" r="0.62"><stop offset="0" stop-color="#07080A" stop-opacity="0.93"/><stop offset="0.55" stop-color="#07080A" stop-opacity="0.86"/><stop offset="1" stop-color="#07080A" stop-opacity="0.62"/></radialGradient></defs><rect width="1920" height="1080" fill="url(#v)"/></svg>`)).png().toFile(vignette);
  const ic = {};
  for (const n of ["bot", "flask", "home", "sparkles", "eyeoff", "split", "lock", "target", "ledger", "braces", "image", "zap", "database", "arm", "ruler", "shield", "github", "globe", "check"]) ic[n] = await iconData(n);
  ic.checkInk = await iconData("check", "#F4F4F5");
  const posterB64 = (file) => "data:image/png;base64," + fs.readFileSync(file).toString("base64");

  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.title = "Measure Twice: Simulate twice. Act once.";
  pres.subject = "IFM PAN 2 World Model Build Day pitch";
  pres.author = "Measure Twice";
  pres.company = "Measure Twice";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;

  // ---------- layouts ----------
  pres.defineSlideMaster({
    title: "MT_TITLE", background: { path: bgTitle },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: MX, y: 2.05, w: 5.2, h: 1.85, fontSize: 50, bold: true, color: C.text1, align: "left", valign: "top", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: MX, y: 4.12, w: 5.0, h: 0.95, fontSize: 16, color: C.text2, align: "left", valign: "top", margin: 0 }, text: "" } },
    ],
  });
  const chromeObjs = [
    { image: { data: markPng, x: MX, y: 7.0, w: 0.2, h: 0.2 } },
    { text: { text: "Measure Twice", options: { x: MX + 0.27, y: 6.96, w: 2.5, h: 0.28, fontSize: 10, color: C.accent5, bold: true, margin: 0, valign: "middle" } } },
  ];
  pres.defineSlideMaster({
    title: "MT_CONTENT", background: { path: bgContent },
    margin: [0.5, MX, 0.6, MX],
    slideNumber: { x: W - MX - 0.8, y: 6.96, w: 0.8, h: 0.28, color: C.accent5, fontFace: "Arial", fontSize: 10, align: "right", bold: true },
    objects: [
      ...chromeObjs,
      { placeholder: { options: { name: "kicker", type: "body", x: MX, y: 0.5, w: 9, h: 0.3, fontSize: 11, bold: true, color: C.accent1, charSpacing: 3, margin: 0, align: "left", valign: "middle" }, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: MX, y: 0.84, w: W - 2 * MX, h: 0.75, fontSize: 32, bold: true, color: C.text1, margin: 0, align: "left", valign: "top" }, text: "" } },
    ],
  });
  pres.defineSlideMaster({
    title: "MT_CLOSE", background: { color: THEME.colors.lt1 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 1.5, y: 1.85, w: W - 3, h: 2.2, fontSize: 66, bold: true, color: C.text1, align: "center", valign: "middle", margin: 0 }, text: "" } },
    ],
  });

  // ---------- helpers ----------
  const card = (s, x, y, w, h, o = {}) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: o.r ?? 0.14, fill: { color: o.fill || HEX.card2, transparency: o.tr ?? 0 },
    line: { color: o.line || HEX.line, width: o.lw ?? 0.75 }, objectName: o.name || "card",
    shadow: o.shadow === false ? undefined : { type: "outer", color: "000000", opacity: 0.45, blur: 14, offset: 4, angle: 90 },
  });
  const text = (s, t, o) => s.addText(t, { isTextBox: true, margin: 0, valign: "top", color: C.text1, fontSize: 14, ...o });
  const iconBox = (s, name, x, y, sz = 0.5) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: sz, h: sz, rectRadius: 0.1, fill: { color: HEX.acc, transparency: 88 }, line: { color: HEX.acc, width: 0.75, transparency: 50 }, objectName: `icon-bg-${name}` });
    s.addImage({ data: ic[name], x: x + sz * 0.22, y: y + sz * 0.22, w: sz * 0.56, h: sz * 0.56, objectName: `icon-${name}`, altText: name });
  };
  const chip = (s, label, x, y, kind, w) => {
    const map = { go: [HEX.go, "4ADE80"], block: [HEX.red, "F87171"], ask: [HEX.amber, "FBBF24"], ok: [HEX.go, "04140A"], bad: [HEX.red, "1A0505"], acc: [HEX.acc, HEX.acc] };
    const [base, ink] = map[kind];
    const solid = kind === "ok" || kind === "bad";
    s.addText(label, { isTextBox: true, x, y, w: w || 0.3 + label.length * 0.085, h: 0.26, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 1, color: ink, align: "center", valign: "middle", margin: 0,
      shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.05, fill: { color: base, transparency: solid ? 5 : 85 }, line: { color: base, width: 0.75, transparency: solid ? 0 : 40 }, objectName: `chip-${label}` });
  };
  const pill = (s, bold, rest, x, y, w) => s.addText([{ text: bold, options: { color: C.accent1, bold: true } }, { text: rest, options: { color: "D4D4D8" } }], {
    isTextBox: true, x, y, w, h: 0.34, fontFace: "Arial", fontSize: 11, align: "center", valign: "middle", margin: 0,
    shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.17, fill: { color: HEX.card }, line: { color: HEX.line2, width: 0.75 }, objectName: `pill-${bold}` });
  const content = (n, section, kickerText, title) => {
    const s = pres.addSlide({ masterName: "MT_CONTENT", sectionTitle: section });
    s.addText(`${String(n).padStart(2, "0")}   ${kickerText.toUpperCase()}`, { placeholder: "kicker" });
    s.addText(title.length > 46 ? [{ text: title, options: { fontSize: 26 } }] : title, { placeholder: "title" });
    s.addNotes(notesFor(sc[n - 1]));
    return s;
  };

  // ---------- 1 · Title ----------
  pres.addSection({ title: "Open" });
  {
    const s = pres.addSlide({ masterName: "MT_TITLE", sectionTitle: "Open" });
    s.addImage({ data: markPng, x: MX, y: 1.18, w: 0.55, h: 0.55, objectName: "mark", altText: "Measure Twice mark" });
    text(s, "Measure Twice", { x: MX + 0.7, y: 1.17, w: 4.5, h: 0.58, fontFace: "Arial", fontSize: 28, bold: true, valign: "middle" });
    s.addText([{ text: "Simulate twice.", options: { breakLine: true } }, { text: "Act once.", options: { color: C.accent1 } }], { placeholder: "title" });
    s.addText("A robot that rehearses every move in PAN 2, locks its predictions, and lets physics grade its imagination.", { placeholder: "body" });
    pill(s, "FastPAN2", " × 8 futures", MX, 5.22, 2.05);
    pill(s, "sha256", " prediction ledger", MX + 2.17, 5.22, 2.45);
    pill(s, "MuJoCo", " referee", MX, 5.66, 1.6);
    pill(s, "blind", " judge", MX + 1.72, 5.66, 1.35);
    text(s, [{ text: "IFM PAN 2 WORLD MODEL BUILD DAY", options: { bold: true, color: "C9C9CF" } }, { text: "  ·  SAN FRANCISCO  ·  2026", options: { color: C.accent5 } }], { x: MX, y: 6.78, w: 7, h: 0.3, fontFace: "Arial", fontSize: 10, charSpacing: 2 });
    s.addImage({ path: heroBoard, x: 6.12, y: 1.42, w: 6.5, h: 6.5 * 492 / 840, objectName: "hero-board", altText: "Two PAN 2 dreams above two physics realities, with the PREDICTIONS LOCKED stamp" });
    text(s, `real frames · PAN 2 (FastPAN2) vs MuJoCo referee · run ${d.hero.runId}`, { x: 6.12, y: 5.33, w: 6.5, h: 0.25, fontFace: "Arial", fontSize: 10, color: C.accent5, align: "right" });
    s.addNotes(notesFor(sc[0]));
  }

  // ---------- 2 · Problem ----------
  pres.addSection({ title: "Problem & idea" });
  {
    const s = content(2, "Problem & idea", "The problem", "Some actions don’t have an undo");
    const rows = [["bot", "Robots", "A push that sends the glass off the table."], ["flask", "Labs", "A reagent you can’t un-pour."], ["home", "Homes", "A care robot that doesn’t get a second try."]];
    rows.forEach(([icn, h, p], i) => {
      const y = 2.0 + i * 1.12;
      card(s, MX, y, 4.5, 0.96, { name: `irreversible-${h}` });
      iconBox(s, icn, MX + 0.22, y + 0.23);
      text(s, h, { x: MX + 0.9, y: y + 0.16, w: 3.45, h: 0.32, fontFace: "Arial", fontSize: 17, bold: true });
      text(s, p, { x: MX + 0.9, y: y + 0.5, w: 3.5, h: 0.32, fontSize: 14, color: C.text2 });
    });
    const bx = 5.6, bw = W - MX - bx;
    card(s, bx, 2.0, bw, 3.2, { name: "benchmark" });
    text(s, "PAN 2’S OWN MULTI-STEP PLANNING BENCHMARK · IFM", { x: bx + 0.35, y: 2.22, w: bw - 0.7, h: 0.25, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent5 });
    [[75, "of individual plan steps correct", false, 2.6], [34, "of full multi-step plans correct", true, 3.45]].forEach(([v, lbl, hot, y]) => {
      text(s, `${v}%`, { x: bx + 0.35, y, w: 1.9, h: 0.78, fontFace: "Arial", fontSize: 50, bold: true, color: hot ? C.accent1 : C.text1, valign: "middle" });
      const tx = bx + 2.35, tw = bw - 2.7;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: tx, y: y + 0.14, w: tw, h: 0.13, rectRadius: 0.06, fill: { color: "1A1E25" }, line: { type: "none" }, objectName: "bar-track" });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: tx, y: y + 0.14, w: tw * v / 100, h: 0.13, rectRadius: 0.06, fill: { color: hot ? HEX.acc : HEX.bar }, line: { type: "none" }, objectName: `bar-${v}` });
      text(s, lbl, { x: tx, y: y + 0.38, w: tw, h: 0.3, fontSize: 14, color: C.text2 });
    });
    text(s, [{ text: "IFM’s thesis: world models are for " }, { text: "planning", options: { bold: true, color: C.text1 } }, { text: " (simulate, then act), not pretty video." }],
      { x: bx + 0.35, y: 4.42, w: bw - 0.7, h: 0.6, fontSize: 15, color: "C9C9CF" });
    text(s, [{ text: "The question isn’t " }, { text: "“can it dream?”", options: { color: C.accent5 } }, { text: " It’s " }, { text: "“when should we trust the dream?”", options: { color: C.accent1 } }],
      { x: MX, y: 5.72, w: W - 2 * MX, h: 0.6, fontFace: "Arial", fontSize: 24, bold: true, valign: "middle" });
  }

  // ---------- 3 · Idea ----------
  {
    const s = content(3, "Problem & idea", "The idea", "Rehearse in PAN 2. Lock it. Let physics grade");
    const nodes = [["sparkles", "Imagine", "4 plans × 2 seeds in FastPAN2: 8 futures"], ["eyeoff", "Judge", "Blind VLM, other model family. Never sees the plan."], ["split", "Gate", "Seed consensus + the rule decide"], ["lock", "Lock", "sha256 hash chain before anything moves"], ["target", "Referee", "MuJoCo runs all 4 plans"], ["ledger", "Ledger", "Every prediction gets a ✓ or ✗"]];
    const cw = 1.82, gap = (W - 2 * MX - 6 * cw) / 5, top = 2.35, isz = 0.82;
    s.addShape(pres.shapes.LINE, { x: MX + isz / 2, y: top + isz / 2, w: 5 * (cw + gap), h: 0, line: { color: HEX.acc, width: 1.5, transparency: 35 }, objectName: "loop-track" });
    const dvx = MX + 4 * (cw + gap) - gap / 2;
    s.addShape(pres.shapes.LINE, { x: dvx, y: 1.95, w: 0, h: 3.9, line: { color: "3A3F4B", width: 1, dashType: "dash" }, objectName: "imagination-reality-divider" });
    text(s, "IMAGINATION ←", { x: dvx - 2.1, y: 1.92, w: 2.0, h: 0.25, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent5, align: "right" });
    text(s, "→ REALITY", { x: dvx + 0.1, y: 1.92, w: 2.0, h: 0.25, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent5 });
    nodes.forEach(([icn, h, p], i) => {
      const x = MX + i * (cw + gap);
      const hot = icn === "lock";
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: top, w: isz, h: isz, rectRadius: 0.2, fill: { color: hot ? "1E120C" : HEX.card2 }, line: { color: hot ? HEX.acc : HEX.line2, width: hot ? 1.5 : 0.75 }, objectName: `node-${h}`,
        shadow: { type: "outer", color: hot ? "FF5A1F" : "000000", opacity: hot ? 0.45 : 0.5, blur: hot ? 18 : 12, offset: hot ? 0 : 4, angle: 90 } });
      s.addImage({ data: hot ? ic.lock : ic[icn], x: x + 0.21, y: top + 0.21, w: 0.4, h: 0.4, objectName: `node-icon-${h}` });
      text(s, String(i + 1).padStart(2, "0"), { x, y: top + 1.0, w: cw, h: 0.22, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent5 });
      text(s, h, { x, y: top + 1.22, w: cw, h: 0.42, fontFace: "Arial", fontSize: 21, bold: true, color: hot ? C.accent1 : C.text1 });
      text(s, p, { x, y: top + 1.68, w: cw - 0.05, h: 1.0, fontSize: 14, color: C.text2 });
      if (h === "Gate") { chip(s, "GO", x, top + 2.72, "go", 0.45); chip(s, "BLOCK", x + 0.52, top + 2.72, "block", 0.68); chip(s, "ASK", x + 1.27, top + 2.72, "ask", 0.5); }
      if (hot) {
        text(s, "LOCKED", { x: x + 0.1, y: top - 0.2, w: 0.9, h: 0.26, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent1, align: "center", valign: "middle", rotate: -12,
          shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.04, fill: { color: "07080A" }, line: { color: HEX.acc, width: 1.5 } });
        text(s, "/act → 409 until locked", { x, y: top + 2.72, w: cw + 0.15, h: 0.25, fontFace: MONO, fontSize: 10, bold: true, color: "FFB38F" });
      }
    });
    s.addShape(pres.shapes.LINE, { x: MX + isz / 2, y: 6.18, w: 5 * (cw + gap), h: 0, line: { color: "4B5160", width: 1, dashType: "dash", beginArrowType: "triangle" }, objectName: "return-loop" });
    text(s, "every miss → the Break Report → a better next plan", { x: W / 2 - 2.05, y: 6.05, w: 4.1, h: 0.27, fontFace: "Arial", fontSize: 11, color: C.accent5, align: "center", valign: "middle", fill: { color: "07080A" } });
  }

  // ---------- 4 · Demo ----------
  pres.addSection({ title: "Demo" });
  {
    const s = content(4, "Demo", `Real run · ${d.hero.runId}`, "The gate didn’t trust plan D. Physics agreed");
    const vw = 10.4, vh = vw * 910 / 2560, vx = (W - vw) / 2, vy = 1.72;
    s.addMedia({ type: "video", path: A("video/dream_vs_reality_r_492862fa45.mp4"), cover: posterB64(A("poster/dream_vs_reality_r_492862fa45.png")), x: vx, y: vy, w: vw, h: vh, objectName: "video-dream-vs-reality" });
    s.addShape(pres.shapes.RECTANGLE, { x: vx + vw * 0.5, y: vy + vh * 0.5604, w: vw * 0.5, h: vh * 0.4396, fill: { type: "none" }, line: { color: HEX.acc, width: 2.5 }, objectName: "plan-D-callout" });
    text(s, "● DREAM vs REALITY · 4 PLANS · 8 DREAMS", { x: W - MX - 4.2, y: 0.5, w: 4.2, h: 0.3, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: "C9C9CF", align: "right", valign: "middle" });
    const cy = vy + vh + 0.16, cwid = (vw - 0.2) / 2;
    card(s, vx, cy, cwid, 1.2, { name: "go-plans" });
    s.addImage({ data: ic.checkInk, x: vx + 0.2, y: cy + 0.2, w: 0.3, h: 0.3, objectName: "check" });
    const goPlans = d.hero.plans.filter((p) => p.verdict === "GO").map((p) => p.plan_id).join(" & ");
    text(s, [
      { text: `Plans ${goPlans}: GO.`, options: { bold: true } },
      { text: ` Both seeds agreed, and reality passed both (${d.hero.committed.correct}/${d.hero.committed.total}). Plan B: ASK; reality passed.`, options: { color: "C9C9CF", breakLine: true } },
      { text: `Locked as sha256 ${d.hero.short}… before the referee ran.`, options: { color: C.accent5 } },
    ], { x: vx + 0.65, y: cy + 0.12, w: cwid - 0.8, h: 0.96, fontSize: 14 });
    card(s, vx + cwid + 0.2, cy, cwid, 1.2, { name: "plan-D", fill: "1B120D", line: HEX.acc });
    text(s, "D", { x: vx + cwid + 0.4, y: cy + 0.18, w: 0.32, h: 0.32, fontFace: "Arial", fontSize: 13, bold: true, color: C.accent1, align: "center", valign: "middle", shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.06, line: { color: HEX.acc, width: 1.25 } });
    text(s, [{ text: "PAN 2 imagined the cup clipping the blue ball.", options: { bold: true } }, { text: " Its two dreams disagreed about what came next, so the gate said ", options: { color: "C9C9CF" } }, { text: "ASK", options: { bold: true, color: C.accent4 } }, { text: ", not GO. ", options: { color: "C9C9CF" } }, { text: "In reality, the ball rolled off the table.", options: { bold: true } }],
      { x: vx + cwid + 0.85, y: cy + 0.12, w: cwid - 1.0, h: 0.96, fontSize: 14 });
  }

  // ---------- 5 · Architecture ----------
  pres.addSection({ title: "How it works" });
  {
    const s = content(5, "How it works", "Architecture", "Built so every prediction is falsifiable");
    const aw = 9.9, ah = aw * 630 / 1500;
    s.addImage({ path: archCrop, x: (W - aw) / 2, y: 1.72, w: aw, h: ah, objectName: "architecture", altText: "Architecture: Scene → Claude reasoner → caption compiler → FastPAN2 ×8 → blind judge → gate → LOCK → MuJoCo referee → renderer → ledger → break report" });
    const eng = [["One ActionSpec", "caption + trajectory"], ["No outcome leakage", "linter + schema check"], ["Pre-push pose", "dreams only the contact"], ["Token bucket + cache", "rate limit, instant replay"], ["Blind judge", "other model family"]];
    const ew = (W - 2 * MX - 4 * 0.14) / 5, ey = 1.72 + ah + 0.12;
    eng.forEach(([b, sub], i) => {
      const x = MX + i * (ew + 0.14);
      card(s, x, ey, ew, 0.82, { name: `eng-${i + 1}`, shadow: false });
      text(s, String(i + 1), { x: x + 0.12, y: ey + 0.13, w: 0.24, h: 0.24, fontFace: "Arial", fontSize: 10, bold: true, color: C.accent1, align: "center", valign: "middle", shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.04, line: { color: HEX.acc, width: 1 } });
      text(s, [{ text: b, options: { bold: true, breakLine: true, color: C.text1, fontSize: 11.5 } }, { text: sub, options: { color: C.text2, fontSize: 10.5 } }], { x: x + 0.44, y: ey + 0.12, w: ew - 0.5, h: 0.6, fontFace: "Arial" });
    });
  }

  // ---------- 6 · Why PAN 2 ----------
  {
    const s = content(6, "How it works", "Why PAN 2 specifically", "Every plan becomes a controlled experiment");
    const reasons = [["braces", "Structured, timed captions", "The scene block is frozen per scene. Only the action event changes between plans."], ["image", "First-frame conditioning", "Every dream starts from the exact scene: a twin render, a webcam still, or a phone photo."], ["zap", "FastPAN2 speed", "A 5-second clip in 2.69 s on 8×B300 (IFM’s figure) makes 8 futures per decision affordable."]];
    reasons.forEach(([icn, h, p], i) => {
      const y = 2.0 + i * 1.4;
      iconBox(s, icn, MX, y);
      text(s, h, { x: MX + 0.72, y: y - 0.02, w: 4.9, h: 0.38, fontFace: "Arial", fontSize: 19, bold: true });
      text(s, p, { x: MX + 0.72, y: y + 0.4, w: 4.9, h: 0.8, fontSize: 14, color: C.text2 });
    });
    text(s, "PAN 2: LLM conceptual reasoner → 29B MMDiT · 1248×704 @ 24 fps · Apache-2.0", { x: MX, y: 6.3, w: 5.6, h: 0.3, fontFace: "Arial", fontSize: 10, color: C.accent5 });
    const vw = 5.55, vx = W - MX - vw, vh = vw * 704 / 1248;
    s.addMedia({ type: "video", path: A("video/sample_pan2.mp4"), cover: posterB64(A("poster/sample_pan2.png")), x: vx, y: 1.8, w: vw, h: vh, objectName: "video-raw-pan2" });
    text(s, "RAW PAN 2 OUTPUT · UNEDITED · 5 s", { x: vx, y: 1.8 + vh + 0.06, w: vw, h: 0.24, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent1 });
    const cy = 1.8 + vh + 0.4, chh = 6.82 - cy;
    card(s, vx, cy, vw, chh, { name: "caption-excerpt", fill: HEX.card, shadow: false });
    text(s, "REAL CAPTION · SCENE FROZEN · ACTION VARIES", { x: vx + 0.2, y: cy + 0.12, w: vw - 0.4, h: 0.22, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 1, color: C.accent5 });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: vx + 0.12, y: cy + chh - 0.5, w: vw - 0.24, h: 0.36, rectRadius: 0.05, fill: { color: HEX.acc, transparency: 86 }, line: { color: HEX.acc, width: 0.75, transparency: 30 }, objectName: "varying-line" });
    text(s, [
      { text: '"perspective_view": "Static elevated … fixed camera",', options: { breakLine: true, color: "8B8B95" } },
      { text: '"subjects_lifecycle": [ paddle, cup, bottle, tower, ball ],', options: { breakLine: true, color: "8B8B95" } },
      { text: '"contained_actions": [', options: { color: "8B8B95" } },
    ], { x: vx + 0.22, y: cy + 0.42, w: vw - 0.44, h: chh - 0.98, fontFace: MONO, fontSize: 10, valign: "top" });
    text(s, '"<|Subject1|> pushes <|Subject2|> quickly toward the camera"', { x: vx + 0.22, y: cy + chh - 0.5, w: vw - 0.44, h: 0.36, fontFace: MONO, fontSize: 10, bold: true, color: "FFD2BF", valign: "middle" });
  }

  // ---------- 7 · Results ----------
  pres.addSection({ title: "Evidence" });
  let errorBars = null;
  {
    const s = content(7, "Evidence", "Results · live ledger", d.headline.replace(/\.$/, ""));
    const rows = d.groups.flatMap((g) => g.rows.map((p) => ({ ...p, scopeTag: g.rows[0].scope === "committed" ? "committed plans" : "all plans" })));
    const labels = rows.map((p) => `${p.label} · ${p.correct}/${p.total} (${p.scopeTag})`);
    const cx = MX, cyy = 1.75, cwid = 7.55, ch = 4.75;
    card(s, cx, cyy, cwid, ch, { name: "chart-card", shadow: false, fill: HEX.card });
    s.addChart(pres.charts.BAR, [{ name: "Accuracy vs exact physics", labels, values: rows.map((p) => p.accuracy) }], {
      x: cx + 0.1, y: cyy + 0.4, w: cwid - 0.2, h: ch - 0.75, barDir: "bar", catAxisOrientation: "maxMin", valAxisMinVal: 0, valAxisMaxVal: 1, valAxisMajorUnit: 0.25,
      valAxisLabelFormatCode: "0%", dataLabelFormatCode: "0%", showValue: true, dataLabelPosition: "inBase", dataLabelColor: "FFFFFF", dataLabelFontSize: 10, dataLabelFontBold: true,
      chartColors: rows.map((p) => (p.hero ? HEX.acc : HEX.bar)), barGapWidthPct: 55,
      catAxisLabelColor: "C9C9CF", valAxisLabelColor: "71717A", catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt",
      valGridLine: { color: "262B35", size: 0.5 }, catGridLine: { style: "none" }, catAxisLineShow: false, valAxisLineShow: false, showLegend: false,
      showTitle: false, objectName: "results-chart", altText: labels.join("; "),
    });
    errorBars = { plus: rows.map((p) => Math.max(0, p.ci[1] - p.accuracy)), minus: rows.map((p) => Math.max(0, p.accuracy - p.ci[0])) };
    text(s, "PASS / FAIL PREDICTED BEFORE ACTING · VS EXACT PHYSICS", { x: cx + 0.25, y: cyy + 0.15, w: cwid - 0.5, h: 0.24, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 1.5, color: C.accent5 });
    text(s, `whiskers = Wilson 95% interval · orange = PAN 2 · base rate ${d.baseRate ? `${d.baseRate.correct}/${d.baseRate.total} pass, so “always GO” is strong` : ""}`, { x: cx + 0.25, y: cyy + ch - 0.33, w: cwid - 0.5, h: 0.22, fontFace: "Arial", fontSize: 10, color: C.accent5 });

    const tx = cx + cwid + 0.25, tw = W - MX - tx;
    const tile = (y, h, label, big, side, body) => {
      card(s, tx, y, tw, h, { name: `tile-${label}`, shadow: false });
      text(s, label.toUpperCase(), { x: tx + 0.22, y: y + 0.14, w: tw - 0.44, h: 0.22, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 1.5, color: C.accent5 });
      text(s, big, { x: tx + 0.22, y: y + 0.38, w: 1.7, h: 0.55, fontFace: "Arial", fontSize: 30, bold: true, valign: "middle" });
      if (side) text(s, side, { x: tx + 1.9, y: y + 0.45, w: tw - 2.1, h: 0.42, fontFace: "Arial", fontSize: 11, bold: true, color: C.text2, valign: "middle" });
      text(s, body, { x: tx + 0.22, y: y + 0.95, w: tw - 0.44, h: h - 1.05, fontSize: 12, color: C.text2 });
    };
    const sel = d.selection || { pan2: { success: 0, total: 0 }, photo_only: { success: 0, total: 0 } };
    if (d.safetyStory) tile(1.75, 1.5, "Safety · real failures let through", `${d.safety.gate.let_through}/${d.safety.real_failures}`, `PAN 2 gate · photo-only ${d.safety.photo_only.let_through}/${d.safety.real_failures}`,
      `Blocked ${d.safety.gate.blocked}, asked on ${d.safety.gate.asked}. Price: asks on ${Math.round(d.safety.asked_rate * 100)}% of plans.`);
    else tile(1.75, 1.5, "Coverage · abstains when unsure", `${d.coverage.committed}/${d.coverage.total}`, `committed · ${d.coverage.asked} sent to ASK`,
      d.disagree.total ? `Seed agreement: right ${f(d.agree)} when dreams agree, ${f(d.disagree)} when they don’t.` : `First seed right ${f(d.agree)} where both seeds agreed.`);
    tile(3.38, 1.5, "Judge validity", `${d.judge.correct}/${d.judge.total}`, d.judge.field_total ? `${d.judge.field_correct}/${d.judge.field_total} outcome fields` : "", "The blind judge, on the referee’s real clips, matches exact physics.");
    tile(5.01, 1.49, "Selection success", `${sel.pan2.success}/${sel.pan2.total}`, sel.pan2.abstained ? `abstained on ${sel.pan2.abstained}` : "", `Chosen plan passed in reality. Photo-only ${sel.photo_only.success}/${sel.photo_only.total} · random ${P(sel.random_expected ?? 0)} expected.`);
    text(s, `${d.n} graded plans · ${d.nRuns} runs · confidently wrong: ${d.confidentlyWrong} · hash chain ${d.chainValid ? "verified ✓" : "INVALID"} · small n: read the counts · snapshot ${d.snapshotStr}`,
      { x: MX, y: 6.6, w: W - 2 * MX, h: 0.25, fontFace: "Arial", fontSize: 10, color: C.accent5 });
  }

  // ---------- 8 · Breaks ----------
  {
    const s = content(8, "Evidence", "Where PAN 2 breaks", "Every miss is logged. That’s a gift to IFM");
    const ex = d.breaks.examples;
    const gw = (W - 2 * MX - 3 * 0.18) / 4, gh = gw * 704 / 1248;
    ex.forEach((e, i) => {
      const x = MX + i * (gw + 0.18);
      s.addMedia({ type: "video", path: A(`video/break_${e.key}.mp4`), cover: posterB64(A(`poster/break_${e.key}.png`)), x, y: 1.75, w: gw, h: gh, objectName: `video-break-${e.key}` });
      text(s, e.type, { x: x + gw - 1.48, y: 1.82, w: 1.4, h: 0.24, fontFace: "Arial", fontSize: 10, bold: true, color: "FBBF24", align: "center", valign: "middle", shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.03, fill: { color: "07080A", transparency: 15 }, line: { color: HEX.amber, width: 0.75, transparency: 40 } });
      text(s, e.title, { x, y: 1.75 + gh + 0.1, w: gw, h: 0.32, fontFace: "Arial", fontSize: 15, bold: true });
      text(s, e.note, { x, y: 1.75 + gh + 0.43, w: gw, h: 0.62, fontSize: 13, color: C.text2 });
      text(s, `${e.run} · plan ${e.plan} · seed ${e.seed}`, { x, y: 1.75 + gh + 1.05, w: gw, h: 0.2, fontFace: MONO, fontSize: 10, color: C.accent5 });
    });
    const ry = 4.78, rh = 1.25;
    card(s, MX, ry, 2.0, rh, { name: "breaks-total", fill: "1B120D", line: HEX.acc, shadow: false });
    text(s, String(d.breaks.total), { x: MX + 0.2, y: ry + 0.1, w: 1.7, h: 0.6, fontFace: "Arial", fontSize: 38, bold: true, color: C.accent1, valign: "middle" });
    text(s, `flagged dreams across ${d.breaks.runs} runs`, { x: MX + 0.2, y: ry + 0.7, w: 1.7, h: 0.4, fontSize: 12, color: "C9C9CF" });
    const tw = (W - 2 * MX - 2.0 - 4 * 0.14) / 4;
    d.breaks.types.forEach((t, i) => {
      const x = MX + 2.0 + 0.14 + i * (tw + 0.14);
      card(s, x, ry, tw, rh, { name: `type-${t.type}`, shadow: false });
      text(s, String(t.count), { x: x + 0.18, y: ry + 0.08, w: 0.9, h: 0.42, fontFace: "Arial", fontSize: 26, bold: true, valign: "middle" });
      text(s, t.type, { x: x + 0.18, y: ry + 0.5, w: tw - 0.3, h: 0.2, fontFace: MONO, fontSize: 10, bold: true, color: "FBBF24", valign: "middle" });
      text(s, (TYPE_INFO[t.type] || {}).desc || "", { x: x + 0.18, y: ry + 0.74, w: tw - 0.3, h: 0.46, fontSize: 10.5, color: C.text2 });
    });
    iconBox(s, "database", MX, 6.2, 0.44);
    text(s, [{ text: "Each one comes with its clip, caption and seed: ", options: { color: "C9C9CF" } }, { text: "a ready-made, reproducible PAN 2 evaluation set.", options: { bold: true } }, { text: "   GET /api/breaks", options: { fontFace: MONO, color: C.accent1, bold: true } }],
      { x: MX + 0.6, y: 6.2, w: W - 2 * MX - 0.6, h: 0.44, fontSize: 15, valign: "middle" });
  }

  // ---------- 9 · Impact ----------
  pres.addSection({ title: "Close" });
  {
    const s = content(9, "Close", "Impact & what’s next", "A preflight check for anything you can’t undo");
    const who = [["arm", "Robot teams", "GO / BLOCK / ASK before irreversible actions."], ["ruler", "Sim-to-real evaluation", "Calibrated trust in a world model, per scene."], ["shield", "IFM evaluation & red-teaming", "A falsifiable harness for PAN 2’s failures."]];
    who.forEach(([icn, h, p], i) => {
      const y = 1.78 + i * 1.08;
      card(s, MX, y, 6.15, 0.94, { name: `who-${h}` });
      iconBox(s, icn, MX + 0.22, y + 0.22);
      text(s, h, { x: MX + 0.9, y: y + 0.13, w: 5.1, h: 0.34, fontFace: "Arial", fontSize: 17, bold: true });
      text(s, p, { x: MX + 0.9, y: y + 0.48, w: 5.1, h: 0.36, fontSize: 14, color: C.text2 });
    });
    const rx = 7.12, rw = W - MX - rx;
    card(s, rx, 1.78, rw, 3.1, { name: "roadmap" });
    text(s, "ROADMAP", { x: rx + 0.3, y: 1.95, w: 3, h: 0.22, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent5 });
    const road = [["SO-100 arm", "Same ActionSpec, now a real joint trajectory"], ["Closed-loop replanning", "last_frame.png becomes the next first frame"], ["“Scrub the future”", "Interactive previews on Reactor real-time serving"], ["Publish the Break Report", "An open PAN 2 evaluation dataset"]];
    s.addShape(pres.shapes.LINE, { x: rx + 0.45, y: 2.4, w: 0, h: 2.1, line: { color: HEX.acc, width: 1.25, transparency: 40 }, objectName: "roadmap-line" });
    road.forEach(([b, sub], i) => {
      const y = 2.3 + i * 0.62;
      text(s, String(i + 1), { x: rx + 0.33, y, w: 0.24, h: 0.24, fontFace: "Arial", fontSize: 10, bold: true, color: C.accent1, align: "center", valign: "middle", shape: pres.shapes.OVAL, fill: { color: "07080A" }, line: { color: HEX.acc, width: 1.25 } });
      text(s, [{ text: b, options: { bold: true, breakLine: true, fontSize: 14, color: C.text1 } }, { text: sub, options: { fontSize: 12, color: C.text2 } }], { x: rx + 0.75, y: y - 0.05, w: rw - 0.95, h: 0.58 });
    });
    card(s, MX, 5.2, W - 2 * MX, 1.3, { name: "sdk", fill: HEX.card, shadow: false });
    text(s, "PYTHON SDK", { x: W - MX - 1.5, y: 5.32, w: 1.3, h: 0.2, fontFace: "Arial", fontSize: 10, bold: true, charSpacing: 2, color: C.accent5, align: "right" });
    text(s, [
      { text: "from", options: { color: "FF8A5C" } }, { text: " sdk.measure_twice " }, { text: "import", options: { color: "FF8A5C" } }, { text: " MeasureTwice", options: { breakLine: true } },
      { text: "r = MeasureTwice().rehearse(layout, " }, { text: '"Clear the red cup without knocking anything off the table"', options: { color: "A3E635" } }, { text: ")", options: { breakLine: true } },
      { text: "r.verdicts   " }, { text: "# GO / BLOCK / ASK per plan, then .lock() and .act()", options: { color: C.accent5 } },
    ], { x: MX + 0.3, y: 5.32, w: W - 2 * MX - 1.9, h: 1.06, fontFace: MONO, fontSize: 12, color: "C9C9CF", valign: "middle" });
  }

  // ---------- 10 · Close ----------
  {
    const s = pres.addSlide({ masterName: "MT_CLOSE", sectionTitle: "Close" });
    const tiles = ["dream_A", "dream_B", "dream_C", "dream_D", "real_A", "real_B", "real_C", "real_D"];
    const mw = W / 4, mh = H / 2;
    tiles.forEach((t, i) => s.addImage({ path: A(`img/${t}.jpg`), x: (i % 4) * mw, y: Math.floor(i / 4) * mh, w: mw, h: mh, sizing: { type: "cover", w: mw, h: mh }, transparency: 35, objectName: `mosaic-${t}` }));
    s.addImage({ path: vignette, x: 0, y: 0, w: W, h: H, objectName: "vignette" });
    s.addImage({ data: markPng, x: W / 2 - 0.33, y: 0.95, w: 0.66, h: 0.66, objectName: "mark" });
    s.addText([{ text: "Measure twice.", options: { breakLine: true } }, { text: "Act once.", options: { color: C.accent1 } }], { placeholder: "title" });
    const lw = 4.7, lx = W / 2 - lw - 0.1;
    [["github", "github.com/vnmoorthy/measure-twice", "https://github.com/vnmoorthy/measure-twice", lx], ["globe", "vnmoorthy.github.io/measure-twice", "https://vnmoorthy.github.io/measure-twice/", W / 2 + 0.1]].forEach(([icn, label, url, x]) => {
      card(s, x, 4.3, lw, 0.6, { name: `link-${icn}`, fill: HEX.card, line: HEX.line2, shadow: false });
      s.addImage({ data: ic[icn], x: x + 0.2, y: 4.45, w: 0.3, h: 0.3, objectName: `icon-${icn}` });
      text(s, [{ text: label, options: { hyperlink: { url } } }], { x: x + 0.6, y: 4.3, w: lw - 0.7, h: 0.6, fontFace: MONO, fontSize: 14, bold: true, valign: "middle" });
    });
    const stack = [["FastPAN2", " × 8 futures", 1.85], ["Claude Opus 5.5", " reasoner", 2.15], ["GPT-6.3-astra", " blind judge", 2.3], ["sha256", " ledger", 1.25], ["MuJoCo", " referee", 1.45], ["Blender", " twin", 1.2]];
    const total = stack.reduce((a, x) => a + x[2], 0) + (stack.length - 1) * 0.12;
    let sx = (W - total) / 2;
    for (const [b, r, w] of stack) { pill(s, b, r, sx, 5.2, w); sx += w + 0.12; }
    text(s, "Thank you, IFM · FastVideo · Reactor · B.E.L.L.E Community", { x: 0, y: 6.0, w: W, h: 0.3, fontFace: "Arial", fontSize: 11, color: C.accent5, align: "center", charSpacing: 1 });
    s.addNotes(notesFor(sc[9]));
  }

  const out = path.join(DECK, "Measure-Twice.pptx");
  await pres.writeFile({ fileName: out });
  await postProcess(out, { errorBars });
  return out;
}
