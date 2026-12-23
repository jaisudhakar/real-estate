export const NS = 'http://www.w3.org/2000/svg';
/** the mark: a sun going down behind two towers. Parts are named so the preloader can move them. */
let uid = 0;
export const logo = () => { const id = `hz${uid++}`; return `
<svg class="logo" viewBox="0 0 200 116" aria-hidden="true">
  <defs><clipPath id="${id}"><rect x="0" y="0" width="200" height="73"/></clipPath></defs>
  <g clip-path="url(#${id})"><circle class="l-sun" cx="72" cy="66" r="18" fill="#c07a3a"/></g>
  <path class="l-a" d="M76 73V41a9 9 0 0 1 9-9h9.500V73z" fill="#12281f"/>
  <path class="l-b" d="M97.500 73V17a9 9 0 0 1 9-9h10a9 9 0 0 1 9 9V73z" fill="#12281f"/>
  <g class="l-win" fill="#e2a862"><rect x="106" y="17" width="4.900" height="4.900"/><rect x="112" y="17" width="4.900" height="4.900"/><rect x="106" y="23" width="4.900" height="4.900"/><rect x="112" y="23" width="4.900" height="4.900"/></g>
  <path class="l-line" d="M42 74H158" stroke="#12281f" stroke-width="1.600"/>
  <g class="l-name" fill="#12281f" font-family="'Bodoni Moda Variable',serif" font-weight="600" font-size="25" text-anchor="middle">${[...'SOLSTICE'].map((c, i) => `<text x="${[37, 57.5, 76.5, 93, 110, 124.5, 140.5, 160][i]}" y="98">${c}</text>`).join('')}</g>
  <text class="l-sub" x="101" y="111" fill="#a4642c" font-family="'Figtree Variable',sans-serif" font-weight="600" font-size="7.200" letter-spacing="3.900" text-anchor="middle">RESIDENCES</text>
</svg>`; };
/** one formula for the bar: a rounded strip with a sign hanging from its middle on soft shoulders. The preloader's page folds into it. */
export function barPath(x: number, y: number, w: number, h: number, r: number, sw: number, sh: number, k = 1) {
  const m = x + w / 2, a = m - sw / 2, b = m + sw / 2, B = y + h, s = Math.min(26, sh * .9) * k, q = Math.min(20, sh * .6) * k;
  return `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${B - r}Q${x + w} ${B} ${x + w - r} ${B}H${b + s}C${b + s * .45} ${B} ${b + s * .2} ${B + sh * .22} ${b} ${B + sh * .5}C${b - q * .4} ${B + sh * .9} ${b - q} ${B + sh} ${b - q * 1.7} ${B + sh}H${a + q * 1.7}C${a + q} ${B + sh} ${a + q * .4} ${B + sh * .9} ${a} ${B + sh * .5}C${a - s * .2} ${B + sh * .22} ${a - s * .45} ${B} ${a - s} ${B}H${x + r}Q${x} ${B} ${x} ${B - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
}
