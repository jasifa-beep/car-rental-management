import { escapeHtml } from "./ui.js";

const BODY_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#14b8a6", "#64748b"];
const BG_PAIRS = [
  ["#e0e7ff", "#c7d2fe"],
  ["#e0f2fe", "#bae6fd"],
  ["#d1fae5", "#a7f3d0"],
  ["#fef3c7", "#fde68a"],
  ["#fee2e2", "#fecaca"],
  ["#ede9fe", "#ddd6fe"],
];

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

// body = rounded lower body, cabin = roof/windows polygon (side view, car facing right)
const SHAPES = {
  SUV: { body: [110, 225, 580, 100, 28], cabin: "M240 225 L285 150 L560 150 L610 225 Z", glass: "M262 220 L295 162 L400 162 L400 220 Z M416 220 L416 162 L550 162 L588 220 Z" },
  MPV: { body: [110, 230, 580, 92, 34], cabin: "M230 230 L272 150 L590 150 L620 230 Z", glass: "M252 225 L282 162 L392 162 L392 225 Z M408 225 L408 162 L580 162 L604 225 Z" },
  Hatchback: { body: [140, 240, 520, 80, 30], cabin: "M260 240 L310 165 L520 165 L610 240 Z", glass: "M282 235 L318 175 L410 175 L410 235 Z M426 235 L426 175 L514 175 L578 235 Z" },
  Sedan: { body: [120, 235, 560, 85, 30], cabin: "M270 235 L330 168 L500 168 L585 235 Z", glass: "M292 230 L338 178 L410 178 L410 230 Z M426 230 L426 178 L494 178 L556 230 Z" },
};

export function carPlaceholder(car) {
  const brand = car?.Brand || car?.brand || "";
  const model = car?.Model || car?.model || "";
  const category = car?.Category || car?.category || "Sedan";
  const key = `${brand} ${model}`;
  const h = hash(key);
  const [bg1, bg2] = BG_PAIRS[h % BG_PAIRS.length];
  const color = BODY_COLORS[(h >>> 3) % BODY_COLORS.length];
  const shape = SHAPES[category] || SHAPES.Sedan;
  const [bx, by, bw, bh, br] = shape.body;
  const electric = category === "Electric";
  const wheel = (cx) =>
    `<circle cx="${cx}" cy="322" r="46" fill="#0f172a"/><circle cx="${cx}" cy="322" r="24" fill="#cbd5e1"/><circle cx="${cx}" cy="322" r="8" fill="#64748b"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient></defs>
<rect width="800" height="450" fill="url(#g)"/>
<g transform="translate(0,-28)">
<ellipse cx="400" cy="372" rx="290" ry="20" fill="#0f172a" opacity="0.12"/>
<path d="${shape.cabin}" fill="${color}"/>
<path d="${shape.glass}" fill="#e0f2fe" opacity="0.92"/>
<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${br}" fill="${color}"/>
<rect x="${bx}" y="${by + 38}" width="${bw}" height="6" fill="#ffffff" opacity="0.25"/>
${electric ? `<rect x="${bx + 30}" y="${by + 52}" width="${bw - 60}" height="5" rx="2" fill="#5eead4"/>` : ""}
<rect x="${bx + bw - 34}" y="${by + 14}" width="26" height="14" rx="5" fill="#fef9c3"/>
<rect x="${bx + 8}" y="${by + 14}" width="20" height="14" rx="5" fill="#fca5a5"/>
${wheel(250)}${wheel(570)}
</g>
</svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

/** <img> yang selalu menampilkan sesuatu: foto asli bila bisa dimuat, kalau tidak ilustrasi otomatis. */
export function carImgHtml(car, className = "w-full h-full object-cover") {
  const src = car.ImageUrl ? car.ImageUrl : carPlaceholder(car);
  return `<img class="car-img ${className}" src="${escapeHtml(src)}" alt="${escapeHtml(car.Brand)} ${escapeHtml(car.Model)}" loading="lazy" referrerpolicy="no-referrer" data-brand="${escapeHtml(car.Brand)}" data-model="${escapeHtml(car.Model)}" data-category="${escapeHtml(car.Category || "")}" />`;
}

/** Pasang fallback untuk semua gambar mobil di dalam root (panggil setelah innerHTML di-set). */
export function wireCarImages(root) {
  root.querySelectorAll("img.car-img").forEach((img) => {
    if (img.dataset.wired) return;
    img.dataset.wired = "1";
    const fallback = () => {
      if (img.dataset.fallback) return;
      img.dataset.fallback = "1";
      img.src = carPlaceholder({ Brand: img.dataset.brand, Model: img.dataset.model, Category: img.dataset.category });
    };
    img.addEventListener("error", fallback);
    img.addEventListener("load", () => {
      if (img.naturalWidth === 0) fallback();
    });
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) fallback();
  });
}
