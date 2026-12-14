// A measured drawing of two ledgers feeding the output. The view changes
// with the selected adapters, the operation and the evidence state.
import { names } from "./model.mjs";
const colors = {
  github: "#232932",
  vercel: "#171b24",
  cloudwatch: "#a43779",
  sentry: "#4a345f",
  mercadopago: "#087cbe",
  aws: "#223345",
  azure: "#1276bf",
  stripe: "#6755d9",
  abacatepay: "#127856",
  rest: "#187754",
  graphql: "#a43779",
  csv: "#187754",
  json: "#2255a1",
};
export function mark(src) {
  const glyph = [
    "github",
    "vercel",
    "sentry",
    "cloudwatch",
    "mercadopago",
  ].includes(src)
    ? '<text fill="white" x="16" y="20" text-anchor="middle" font-size="12" font-weight="700">' +
      {
        github: "GH",
        vercel: "▲",
        sentry: "S",
        cloudwatch: "CW",
        mercadopago: "MP",
      }[src] +
      "</text>"
    : src === "abacatepay"
      ? '<path d="M16 5c-3 0-4 5-7 10a8 8 0 1 0 14 0c-3-5-4-10-7-10Z" fill="#ceef9c"/><circle cx="16" cy="19" r="4.6" fill="#755332"/>'
      : '<text fill="white" font-size="' +
        (src === "stripe"
          ? 26
          : ["aws", "csv", "rest", "graphql"].includes(src)
            ? 10
            : 14) +
        '" font-family="Arial,sans-serif" font-weight="bold" text-anchor="middle" x="16" y="' +
        (src === "stripe" ? 24 : 20) +
        '">' +
        {
          rest: "API",
          graphql: "GQL",
          aws: "aws",
          azure: "Az",
          stripe: "S",
          csv: "CSV",
          json: "{ }",
        }[src] +
        "</text>";
  return (
    '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="7" fill="' +
    colors[src] +
    '"/>' +
    glyph +
    "</svg>"
  );
}
function ledger(src, x, flip) {
  const color = colors[src];
  return `<g transform="translate(${x} 8)">
 <g transform="scale(${flip} 1)" stroke="#152d4b" stroke-linejoin="round">
 <path d="M-83 87 -6 123 88 80 8 45Z" fill="url(#shade)" stroke="none"/>
 ${[14, 7, 0]
   .map(
     (dy, i) => `<g transform="translate(0 ${dy})">
 <path d="M-75 70 3 36 75 66 -4 103Z" fill="#fbfdff" stroke-width="1.6"/>
 <path d="M-75 70 -4 103 75 66V72L-4 109 -75 76Z" fill="url(#lines)" stroke-width="1.4"/>
 <path d="M-4 103v6"/>
 ${
   i === 2
     ? `<path d="M-64 70 3 41 63 66 -4 97Z" fill="#e0eafa" stroke-width=".9"/>
 <path d="M-56 70 3 45 55 66 -4 93Z" stroke-width="1" fill="url(#shade)"/>`
     : ""
 }</g>`,
   )
   .join("")}
 <g transform="translate(-30 0) skewY(12)">
 <rect x="4" y="0" width="59" height="74" rx="4" fill="url(#lines)" stroke-width="1.7"/>
 <rect y="3" width="59" height="74" rx="4" fill="#fff" stroke-width="1.7"/>
 <rect x="5" y="8" width="49" height="3" fill="${color}" stroke="none"/>
 <path d="M7 54h45 M7 59h32 M7 64h44 M7 69h22" stroke-width="1.2"/>
 </g></g>
 <g transform="translate(${flip === 1 ? -17 : -14} 21) skewY(${flip * 12}) scale(.98)">${mark(src).replace('class="mark"', 'width="32" height="32"')}</g>
 <text x="0" y="147" text-anchor="middle" font-size="16" font-weight="650" fill="#142742">${names[src]}</text></g>`;
}
export function diagram(a, b, op, blocked) {
  return `<svg class="diagram" viewBox="0 0 520 166" aria-hidden="true">
 <defs>
 <pattern id="lines" patternUnits="userSpaceOnUse" width="3" height="3"><rect width="3" height="3" fill="#dae7f4"/><path d="M0 0V3" stroke="#203759" stroke-width=".85"/></pattern>
 <pattern id="shade" patternUnits="userSpaceOnUse" width="3" height="3"><circle cx="1.5" cy="1.5" r=".7" fill="#476789"/></pattern>
 </defs>
 ${ledger(a, 125, 1)}${ledger(b, 395, -1)}
 <g stroke="${blocked ? "#996113" : "#175bbb"}" stroke-width="2" fill="white">
 <path d="M208 83H312"/><circle cx="208" cy="83" r="4"/><circle cx="312" cy="83" r="4"/>
 <circle cx="260" cy="83" r="22"/>
 <path d="${blocked ? "M260 72v14m0 5v1" : op === "compare" ? "M249 83h22m-8-8 8 8-8 8" : "M250 78h20m-5-5 5 5-5 5m5 5h-20m5-5-5 5 5 5"}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
 </g></svg>`;
}
