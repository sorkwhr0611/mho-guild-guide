// 공략집 점검기: node build.mjs 뒤에 `node tools/check.mjs` 로 돌려요.
// 화면 깨짐(가로 스크롤·잘린 글자·넘치는 칸·undefined/NaN·스크립트 오류), 깨진 사진,
// 없어진 글로 가는 링크, 오래된 날짜 제목, 융광종 일정 누락을 한 번에 검사해요.
// 결과: 표 형태로 출력하고, 문제가 있으면 종료 코드 1. (CHECK_FAST=1 이면 화면 검사는 건너뛰어요)
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, extname } from "node:path";
const require = createRequire(import.meta.url);
const ROOT = new URL("..", import.meta.url).pathname;
const PUB = join(ROOT, "public");
const D = JSON.parse(readFileSync(join(ROOT, "src/data.json"), "utf8"));
const TPL = readFileSync(join(ROOT, "src/template.html"), "utf8");
const fails = [], warns = [];
const F = (m) => fails.push(m), W = (m) => warns.push(m);

/* 1) 데이터·링크 검사 (브라우저 없이) */
const ids = new Set((D.board || []).map((b) => b.id));
const img = (k) => existsSync(join(ROOT, "src/img", k + ".jpg"));
for (const b of D.board || []) {
  for (const k of b.images || []) if (!img(k)) F(`사진 없음: 공략 「${b.title}」 → ${k}.jpg`);
  if (!b.lines || !b.lines.length) F(`본문 없음: 공략 「${b.title}」`);
}
const relb = /const RELB=(\{[\s\S]*?\});/.exec(TPL);
if (relb) for (const id of relb[1].match(/'[^']+'/g) || []) { const v = id.slice(1, -1); if (/^[a-z]+$/.test(v)) continue; if (!ids.has(v)) W(`'공략에서 더 보기'에 없는 글: ${v}`); }
const chrel = /const CHREL=(\{[^}]*\})/.exec(TPL);
if (chrel) for (const m of chrel[1].matchAll(/:'([^']+)'/g)) if (!ids.has(m[1])) W(`숙제 '공략 ›' 버튼이 없는 글을 가리켜요: ${m[1]}`);
const kst = new Date(Date.now() + 9 * 36e5), mon = kst.getUTCMonth() + 1, today = kst.toISOString().slice(5, 10);
const daysAgo = (md) => { const [m, d] = md.split(/[-/]/).map(Number); const y = m >= 10 && mon < 10 ? kst.getUTCFullYear() - 1 : kst.getUTCFullYear(); return (Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - Date.UTC(y, m - 1, d)) / 864e5; };
const titles = [...(D.board || []).map((b) => b.title), ...((D.tipx.more || []).map((m) => m.h + " " + (m.sm || "")))];
for (const t of titles) {
  for (const m of t.matchAll(/(\d{1,2})\/(\d{1,2}) ?기준/g)) if (daysAgo(`${m[1]}-${m[2]}`) > 30) W(`오래된 날짜 제목(30일 넘음): 「${t}」`);
  for (const m of t.matchAll(/(\d{1,2})월/g)) if (+m[1] !== mon && +m[1] <= 12) W(`다른 달이 박힌 제목: 「${t}」`);
}
for (const m of TPL.matchAll(/<h2 class="sec">(\d{1,2})월/g)) if (+m[1] !== mon) W(`템플릿 제목에 ${m[1]}월이 박혀 있어요`);
const evk = (v, end) => { const [d, t] = String(v).split(" "); return Date.parse((d >= "10-01" ? "2026-" : "2027-") + d + "T" + (t || (end ? "23:59" : "00:00")) + ":00+09:00"); };
const ev = D.tipx.cal.ev || [];
if (!ev.some((e) => e[0] === "융광종 토벌" && evk(e[3]) <= Date.now() && Date.now() <= evk(e[4], 1) + 59e3)) W("지금 진행 중인 융광종 토벌 일정이 없어요 (월·금 05:00 교체분 추가 필요)");
if (!ev.some((e) => e[3] && evk(e[3]) > Date.now())) W("앞으로 시작하는 이벤트가 하나도 없어요 (새 일정 확인 필요)");
const iconsJs = (readFileSync(join(PUB, "index.html"), "utf8").match(/icons\.[0-9a-f]+\.js/) || [])[0];
if (iconsJs) { const map = JSON.parse(readFileSync(join(PUB, iconsJs), "utf8").replace(/^window\.__DEF=/, "").replace(/;$/, "")); for (const [k, v] of Object.entries(map)) if (v.startsWith("ic/") && !existsSync(join(PUB, v))) F(`아이콘 파일 없음: ${k}`); }

/* 1-2) 서로 엇갈리는 정보 찾기 (종료 코드에는 영향 없음 · 자동 업데이트가 근거를 찾아 하나로 맞춰요) */
const conflicts = [];
const capM = /const CAP=(\[\[.*?\]\]);/.exec(TPL); const CAP = capM ? JSON.parse(capM[1]) : [];
const capOf = (L) => { let r = 2; CAP.forEach((c) => { if (L >= c[0]) r = c[1]; }); return r; };
const unlockOf = (r) => (CAP.find((c) => c[1] === r) || [])[0];
const strs = []; const walk = (o, where) => { if (typeof o === "string") strs.push([o, where]); else if (Array.isArray(o)) o.forEach((x) => walk(x, where)); else if (o && typeof o === "object") Object.entries(o).forEach(([k, v]) => walk(v, where || k)); };
Object.entries(D).forEach(([k, v]) => { if (k !== "guild") walk(v, k === "board" ? "공략 글" : k); });
for (const line of TPL.split("\n")) if (line.length < 3000 && /(레어도|희귀도)/.test(line)) strs.push([line.replace(/<[^>]+>/g, " "), "화면 설명"]);
const seenC = new Set();
for (const [t, where] of strs) {
  for (const seg0 of t.split(/(?<=[.。])\s/)) {
    let curL = null;
    for (const seg of seg0.split(/\s[+/]\s|,\s/)) {
      const lm = /(?:모험 랭크|랭크|Lv|레벨)\s?(\d{2})/.exec(seg); if (lm) curL = +lm[1];
      if (/지배자/.test(seg) || curL == null) continue;
      const rm = /(일반 무기·방어구|일반 장비|장비 생산·강화 희귀도 상한|장비 희귀도 상한|강화 상한)[^0-9]{0,12}?(?:레어도|희귀도)?(?: 상한)?\s?(\d{1,2})/.exec(seg); if (!rm) continue;
      const R = +rm[2]; const u = unlockOf(R);
      if (u && u !== curL) { const key = `${curL}-${R}`; if (seenC.has(key)) continue; seenC.add(key); conflicts.push(`레벨별 강화 상한: 랭크 ${curL} "${seg.trim().slice(0, 70)}" (${where}) ↔ 강화 상한표는 Lv${u}에 레어도 ${R}`); }
    }
  }
}
const stop = new Set(["법", "팁", "정리", "공략", "기준", "가지", "이벤트", "기본", "운용", "최종", "장비", "각인", "8가지", "9가지", "12가지", "11", "18", "바뀐", "점"]);
const toks = (t) => new Set((t.match(/[가-힣A-Za-z0-9]{2,}/g) || []).filter((w) => !stop.has(w)));
const bl = D.board || [];
for (let i = 0; i < bl.length; i++) for (let j = i + 1; j < bl.length; j++) {
  const a = toks(bl[i].title), b = toks(bl[j].title); const inter = [...a].filter((x) => b.has(x)).length; const uni = new Set([...a, ...b]).size;
  if (uni && inter >= 2 && inter / uni >= 0.6) conflicts.push(`비슷한 주제의 공략 2개: 「${bl[i].title}」(${bl[i].date}) · 「${bl[j].title}」(${bl[j].date}) → 최신 글 하나로 합칠지 확인`);
}
/* 날짜별로 쌓인 글: 소주제 정리 대상 (실패 아님 · 보고만) */
for (const b of bl) {
  const L = b.lines || [];
  const dated = L.filter((l) => /^■\s*\d{1,2}\/\d{1,2}/.test(l) && !/최근 바뀐 점/.test(l)).length;
  if (dated >= 6) conflicts.push(`정리 필요한 글: 「${b.title}」 ${L.length}줄 · 날짜 소제목 ${dated}개 → 소주제(■ 기술/세팅/…)로 합치고 맨 위 「■ 최근 바뀐 점」만 남기기`);
}

/* 2) 화면 검사 (Playwright) */
const MIME = { ".html": "text/html", ".js": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
const srv = createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = join(PUB, p); if (!f.startsWith(PUB) || !existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(readFileSync(f)); }).listen(0);
const port = srv.address().port;
const CHECK = `(()=>{const out=[];const W=innerWidth;const g=document.getElementById('grid');if(!g)return['grid 없음'];
const t=g.innerText;if(/\\bundefined\\b|\\bNaN\\b/.test(t))out.push('undefined/NaN 글자');
if(document.documentElement.scrollWidth>W)out.push('가로 스크롤 '+document.documentElement.scrollWidth+'px');
const vis=e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return false;const s=getComputedStyle(e);return s.visibility!=='hidden'&&s.display!=='none'};
const nm=e=>e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ')[0]:'')+' "'+(e.textContent||'').trim().slice(0,18)+'"';
for(const e of g.querySelectorAll('*')){if(!vis(e))continue;const r=e.getBoundingClientRect();
 if(r.right>W+1&&!e.closest('.tw'))out.push('화면 밖으로 넘침 '+nm(e));
 if(!e.children.length&&e.textContent.trim()&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!=='inline')out.push('글자 잘림 '+nm(e));
 const s=getComputedStyle(e);if(/auto|scroll/.test(s.overflowX+s.overflowY)&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)&&!e.closest('.tw'))out.push('안쪽 스크롤 '+nm(e));
 if(e.tagName==='IMG'&&e.complete&&!e.naturalWidth&&r.top<innerHeight)out.push('깨진 그림 '+(e.getAttribute('src')||'').slice(0,40));}
for(const row of g.querySelectorAll('.evr, tr')){const c=[...row.children].filter(vis).map(x=>x.getBoundingClientRect());for(let i=1;i<c.length;i++){if(c[i].left<c[i-1].right-1&&c[i].top<c[i-1].bottom-1&&c[i-1].top<c[i].bottom-1)out.push('칸 겹침 '+row.className)}}
for(const gr of g.querySelectorAll('.c2,.c3,.homegrid,.hnews')){const cs=[...gr.children].filter(x=>vis(x)&&x.children.length>1);const rows={};cs.forEach(c=>{const k=Math.round(c.getBoundingClientRect().top);(rows[k]=rows[k]||[]).push(c)});
 for(const R of Object.values(rows)){if(R.length<2)continue;for(let i=1;i<3;i++){const L=R.map(c=>c.children[i]).filter(Boolean);if(L.length<2||new Set(L.map(x=>x.className)).size>1)continue;const tops=L.map(x=>x.getBoundingClientRect().top),bots=L.map(x=>x.getBoundingClientRect().bottom);if(Math.max(...tops)-Math.min(...tops)>6&&Math.max(...bots)-Math.min(...bots)>6)out.push('나란한 카드끼리 칸 높이가 달라요 '+nm(R[0]))}}}
{const cs=[...g.querySelectorAll('article.card')].filter(vis);const rows={};cs.forEach(c=>{const k=Math.round(c.getBoundingClientRect().top);(rows[k]=rows[k]||[]).push(c)});for(const R of Object.values(rows)){if(R.length<2)continue;const sig=R.map(c=>[...c.querySelectorAll('tbody>tr'),c.querySelector('.skills')].filter(Boolean).map(t=>Math.round(t.getBoundingClientRect().top-c.getBoundingClientRect().top)));const n=Math.min(...sig.map(x=>x.length));for(let i=0;i<n;i++){const v=sig.map(x=>x[i]);if(Math.max(...v)-Math.min(...v)>3){out.push('나란한 장비 카드끼리 줄 높이가 달라요 '+((R[0].querySelector('h3')||{}).textContent||''));break;}}}}
return [...new Set(out)].slice(0,6)})()`;
const { chromium } = require("playwright");
const br = process.env.CHECK_FAST ? null : await chromium.launch();
if (br) try {
  for (const w of [360, 390, 768, 1280, 2300]) {
    const p = await br.newPage({ viewport: { width: w, height: 900 } });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.route(/fonts\.g/, (r) => r.abort());
    await p.route("**/api/**", (r) => r.fulfill({ contentType: "application/json", body: '{"posts":[],"rows":[]}' }));
    await p.goto(`http://localhost:${port}/#home`); await p.waitForTimeout(800);
    // 360px: 실제 폰 글꼴(IBM Plex)이 더 넓어서, 글자 간격을 넓혀 빡빡한 경우를 흉내 내요
    if (w === 360) await p.addStyleTag({ content: '*{letter-spacing:.07em!important}' });
    const tabs = await p.evaluate(() => TABS);
    for (const t of tabs) {
      await p.evaluate((t) => go(t), t); await p.waitForTimeout(150);
      const a = await p.$("nav.subnav button.all"); if (a && (await a.isVisible())) { await a.click(); await p.waitForTimeout(250); }
      const r = await p.evaluate(CHECK); for (const x of r) F(`[${w}px · ${t} 탭] ${x}`);
      for (const e of errs.splice(0)) F(`[${w}px · ${t} 탭] 스크립트 오류: ${e}`);
    }
    if (w === 390 || w === 1280) for (const b of D.board || []) {
      await p.evaluate((id) => { go("guide"); GP = id; render(); }, b.id); await p.waitForTimeout(120);
      const r = await p.evaluate(CHECK); for (const x of r) F(`[${w}px · 공략 「${b.title}」] ${x}`);
      const bad = await p.evaluate(async () => { const im = [...document.querySelectorAll("#grid img")]; await Promise.all(im.map((i) => { i.loading = "eager"; return Promise.race([i.decode().catch(() => 0), new Promise((r) => setTimeout(r, 5000))]); })); return im.filter((i) => !i.naturalWidth).map((i) => i.getAttribute("src")); });
      for (const s of bad) F(`[${w}px] 공략 「${b.title}」 사진이 안 열려요: ${s}`);
      for (const e of errs.splice(0)) F(`[${w}px · 공략 「${b.title}」] 스크립트 오류: ${e}`);
    }
    await p.close();
  }
  /* 길드 고정 파티 표: 가짜 단원 데이터(tools/guild_fixture.json)로 칸 높이 · 카드 바닥 정렬 확인 */
  const GFX = (() => { const fx = JSON.parse(readFileSync(new URL("./guild_fixture.json", import.meta.url), "utf8"));
    /* 점검용 데이터의 길드전 토요일을 가장 최근(KST · 오늘 포함) 토요일로 맞춰요 — 날짜가 지나면 표가 안 뜨는 걸 막아요 */
    const k = new Date(Date.now() + 9 * 3600e3); k.setUTCDate(k.getUTCDate() - ((k.getUTCDay() + 1) % 7)); fx.saturday = k.toISOString().slice(0, 10);
    return JSON.stringify(fx); })();
  for (const w of [360, 390, 768, 1280, 1440, 2300]) {
    const p = await br.newPage({ viewport: { width: w, height: 900 } });
    const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.route(/fonts\.g/, (r) => r.abort());
    await p.route("https://mho-guild-guide.pages.dev/**", async (r) => {
      const u = new URL(r.request().url());
      if (u.pathname === "/api/guild" && r.request().method() === "GET") return r.fulfill({ contentType: "application/json", body: GFX });
      if (u.pathname.startsWith("/api/")) return r.fulfill({ contentType: "application/json", body: "{}" });
      const res = await fetch(`http://localhost:${port}${u.pathname === "/" ? "/index.html" : u.pathname}`);
      return r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { "content-type": res.headers.get("content-type") || "application/octet-stream" } });
    });
    { const fx = JSON.parse(GFX), p0 = fx.team.parties[0], nm = (fx.roster.find((m) => m.id === p0.members[1]) || {}).name || "";
      await p.addInitScript(([nm, pid]) => { try { localStorage.setItem("mho-guild-nick", JSON.stringify(nm)); sessionStorage.setItem("mho-tpin", JSON.stringify({ [pid]: "0000" })); } catch (e) {} }, [nm, p0.id]); }
    await p.goto("https://mho-guild-guide.pages.dev/#join"); await p.waitForTimeout(1500);
    /* 다음 길드전 라운드가 아직 없으면(일요일 등) 지난 라운드를 다음 토요일 것으로 빌려 표 레이아웃만 점검해요 */
    await p.evaluate(() => { try { if (D.gwar && D.gwar.rounds && D.gwar.date !== gUpSat()) D.gwar = Object.assign({}, D.gwar, { date: gUpSat() }); } catch (e) {} });
    await p.evaluate(() => go("join")); await p.waitForTimeout(800);
    const sb = p.getByText("고정 파티", { exact: true }).first(); if (await sb.count()) { await sb.click(); await p.waitForTimeout(1200); }
    const r = await p.evaluate(() => { const out = []; const nc = document.querySelectorAll(".gtc2x .gpt").length; if (!nc) out.push("고정 파티 표가 안 떠요(점검용 데이터)");
      document.querySelectorAll(".gtl").forEach((g) => { const cards = [...g.querySelectorAll(":scope>.gtc2x")];
        cards.forEach((c) => { const nm = (c.querySelector("h3") || {}).textContent || ""; const hs = [...c.querySelectorAll(".gpt tbody tr")].filter((tr) => tr.querySelector("td.gpc:not(.none)")).map((tr) => Math.round(tr.getBoundingClientRect().height)); if (hs.length && Math.max(...hs) - Math.min(...hs) > 2) out.push("고정 파티 표 줄 높이가 달라요 " + nm);
          c.querySelectorAll(".gpt tbody tr").forEach((tr) => { const t = [...tr.querySelectorAll("td.gpc:not(.none) .gci")].map((i) => i.getBoundingClientRect().top); if (t.length > 1 && Math.max(...t) - Math.min(...t) > 2) out.push("고정 파티 표 칸 안 그림 높이가 달라요 " + nm); }); });
        const rows = {}; cards.forEach((c) => { const k = Math.round(c.getBoundingClientRect().top); (rows[k] = rows[k] || []).push(c); });
        for (const R of Object.values(rows)) { if (R.length < 2) continue; const b = R.map((c) => c.getBoundingClientRect().bottom); if (Math.max(...b) - Math.min(...b) > 2) out.push("나란한 고정 파티 카드 바닥이 달라요"); const t = R.map((c) => { const x = c.querySelector(".gpt"); return x ? x.getBoundingClientRect().top : null; }).filter((x) => x !== null); if (t.length > 1 && Math.max(...t) - Math.min(...t) > 2) out.push("나란한 고정 파티 표 시작 높이가 달라요"); const m = R.map((c) => { const x = c.querySelector(".gcm"); return x ? x.getBoundingClientRect().top : null; }).filter((x) => x !== null); if (m.length > 1 && Math.max(...m) - Math.min(...m) > 2) out.push("나란한 고정 파티 댓글 줄 높이가 달라요"); } });
      if (!document.querySelector(".gtop1 .gpt")) out.push("내 파티(위 카드) 표가 안 떠요(점검용 데이터)");
      document.querySelectorAll(".gpt td *").forEach((e) => { if (parseFloat(getComputedStyle(e).fontSize) > 18) out.push("고정 파티 표 안 글자가 너무 커요 " + e.tagName.toLowerCase() + "." + (e.className || "")); });
      document.querySelectorAll(".gpt .gbon").forEach((e) => { if (e.getBoundingClientRect().height > 24) out.push("보너스 배지가 너무 커요"); });
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push("페이지 가로 스크롤");
      return [...new Set(out)]; });
    for (const x of r) F(`[${w}px · 길드 고정 파티] ${x}`);
    const rr = await p.evaluate(CHECK); for (const x of rr) F(`[${w}px · 길드 고정 파티] ${x}`);
    for (const e of errs.splice(0)) F(`[${w}px · 길드 고정 파티] 스크립트 오류: ${e}`);
    await p.close();
  }
} finally { await br.close(); }
srv.close();

console.log(`\n점검 결과 (${today}) — 문제 ${fails.length}개 · 확인 필요 ${warns.length}개`);
for (const m of [...new Set(fails)]) console.log("❌ " + m);
for (const m of [...new Set(warns)]) console.log("⚠️ " + m);
if (!fails.length && !warns.length) console.log("✅ 이상 없음");
if (conflicts.length) { console.log(`\n🔀 서로 엇갈리는 정보 ${conflicts.length}개 (자동 업데이트가 근거를 찾아 맞춰요)`); for (const c of conflicts) console.log("🔀 " + c); }
process.exit(fails.length ? 1 : 0);
