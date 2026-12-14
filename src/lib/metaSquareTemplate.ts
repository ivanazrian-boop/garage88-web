

type MetaCoverCar = {

  brand?: string | null;

  model?: string | null;

  variant?: string | null;

  year?: number | null;

  color?: string | null;

  odometer?: number | null;

  credit_price?: number | null;

  cash_price?: number | null;

  dp?: number | null;

  cash_only?: boolean | null;

  cover_hero_title?: string | null;

};



/* =====================================================

   ESCAPE HTML

\===================================================== */



function esc(value: unknown): string {

  return String(value ?? "")

    .replaceAll("&", "&amp;")

    .replaceAll("<", "&lt;")

    .replaceAll(">", "&gt;")

    .replaceAll('"', "&quot;")

    .replaceAll("'", "&#039;");

}



/* =====================================================

   FORMAT

\===================================================== */



function formatPriceShort(value?: number | null): string {

  if (

    value === null ||

    value === undefined ||

    !Number.isFinite(value)

  ) {

    return "-";

  }



  if (value >= 1_000_000_000) {

    const miliar = value / 1_000_000_000;



    return `${miliar.toLocaleString("id-ID", {

      maximumFractionDigits: 2,

    })} M`;

  }



  const jt = value / 1_000_000;



  return Number.isInteger(jt)

    ? `${jt}JT`

    : `${jt.toLocaleString("id-ID", {

        maximumFractionDigits: 1,

      })}JT`;

}



function formatKm(value?: number | null): string {

  if (

    value === null ||

    value === undefined ||

    !Number.isFinite(value)

  ) {

    return "-";

  }



  return Math.round(value).toLocaleString("id-ID");

}



/* =====================================================

   CLEAN VARIANT FOR AUTO HERO

\===================================================== */



function cleanVariantForHero(variant?: string | null): string {

  const raw = String(variant ?? "")

    .toUpperCase()

    .replace(/\s+/g, " ")

    .trim();



  if (!raw) {

    return "";

  }



  const removeTokens = new Set([

    "AT",

    "MT",

    "CVT",

    "DCT",

    "ATPM",

    "TSS",

    "FWD",

    "RWD",

    "AWD",

    "4X2",

    "4X4",

    "BLACK",

    "WHITE",

    "PUTIH",

    "HITAM",

    "SILVER",

    "GREY",

    "GRAY",

    "ABU",

    "MERAH",

    "BIRU",

  ]);



  const tokens = raw

    .split(/\s+/)

    .filter(Boolean)

    .filter((token) => !removeTokens.has(token))

    .filter((token) => !/^\d(?:\.\d)?$/.test(token));



  return tokens.join(" ").trim();

}



/* =====================================================

   HERO TITLE

\===================================================== */



function buildHeroTitle(car: MetaCoverCar): string {

  const manualHero = String(car.cover_hero_title ?? "")

    .replace(/\s+/g, " ")

    .trim();



  if (manualHero) {

    return manualHero.toUpperCase();

  }



  const model = String(car.model ?? "")

    .trim()

    .toUpperCase();



  const variant = cleanVariantForHero(car.variant);



  return [model, variant]

    .filter(Boolean)

    .join(" ")

    .replace(/\s+/g, " ")

    .trim();

}



/* =====================================================
   HERO WORDS
===================================================== */

function splitHeroLines(title: string): string[] {
  return title.trim().split(/\\s+/).filter(Boolean);
}


/* =====================================================

   BUILD META COVER

\===================================================== */



export function buildGarage88MetaSquareHtml(

  car: MetaCoverCar,

  sourceImageUrl: string,

  fontMode: "white" | "black" = "black"

): string {

  const textColor = fontMode === "white" ? "#ffffff" : "#000000";

  const textStroke = fontMode === "white" ? "#000000" : "#ffffff";

  const badgeBackground = fontMode === "white" ? "#111111" : "#ffffff";

  const heroTitle = buildHeroTitle(car);
  const year = car.year ? String(car.year) : "";
  const titleWords = splitHeroLines(heroTitle);
  const heroWords = [
    ...titleWords,
    ...(year && !titleWords.includes(year) ? [year] : []),
  ];

  const cashOnly = car.cash_only === true;



  const priceLabel = cashOnly

    ? "CASH ONLY"

    : "OTR";



  const mainPrice = formatPriceShort(

    cashOnly

      ? car.cash_price

      : car.credit_price

  );



  const cashPrice =

    !cashOnly &&

    car.cash_price !== null &&

    car.cash_price !== undefined &&

    Number.isFinite(car.cash_price)

      ? formatPriceShort(car.cash_price)

      : "";



  const km = formatKm(car.odometer);
  const dp = car.dp !== null && car.dp !== undefined && Number.isFinite(car.dp)
    ? formatPriceShort(car.dp)
    : "";



  const headerTop = 150;
  const specTop = 340;
  const dividerTop = 430;


  return `

<!DOCTYPE html>

<html>

<head>

<meta charset="UTF-8" />



<style>

  @import url("https\://fonts.googleapis.com/css2?family=Archivo:wght\@800&display=swap");

\* {

    box-sizing: border-box;

  }



  html,

  body {

    margin: 0;

    padding: 0;

    width: 1080px;

    height: 1080px;

    overflow: hidden;

    background: #ffffff;

    font-family: Arial, Helvetica, sans-serif;

  }



  .cover {

    position: relative;

    width: 1080px;

    height: 1080px;

    overflow: hidden;

    background: #ffffff;

  }



  /* ===================================================

     PHOTOROOM SOURCE

  \=================================================== */



  .source {

    position: absolute;

    inset: 0;

    width: 1080px;

    height: 1080px;

    object-fit: cover;

    object-position: center top;

    z-index: 1;

  }



  /* ===================================================

     HEADER

  \=================================================== */



  .header-block {

    position: absolute;

    z-index: 5;

    top: ${headerTop}px;

    left: 58px;

    right: 58px;

    text-align: center;

  }



  .hero {
    width: 100%;
    font-family: "Archivo", Arial, sans-serif;
    font-size: 94px;
    font-weight: 800;
    line-height: .88;
    letter-spacing: -2px;
    color: ${textColor};
    text-transform: uppercase;
    text-align: center;
  }

  .hero-line {
    display: block;
    text-align: center;
    width: 100%;
    max-width: 918px;
    margin: 0 auto 4px;
    white-space: nowrap;
    text-align: center;
    font-size: var(--line-size, 94px);
    line-height: .88;
  }

  .year-inline {
    display: inline-block;
    color: ${textColor};
    white-space: nowrap;
  }

  .spec-row {

    position: absolute;

    z-index: 6;

    top: ${specTop}px;

    left: 55px;

    right: 55px;

    height: 112px;



    display: flex;

    align-items: center;

    justify-content: center;

    gap: 34px;



    color: ${textColor};

  }



  .spec-label {

    font-size: 25px;

    font-weight: 900;

    color: ${textColor};

    line-height: 1;

  }



  .spec-value {

    font-size: 52px;

    font-weight: 900;

    line-height: 1;

    letter-spacing: -2px;

    color: ${textColor};

  }



  /* ===================================================

     PRICE STACK

  \=================================================== */



  .price-item {

    display: flex;

    align-items: center;

    gap: 10px;

    white-space: nowrap;

  }



  .price-values {

    display: flex;

    flex-direction: column;

    align-items: center;

    justify-content: center;

    gap: 0;

  }



  .price-main {

    font-size: 52px;

    font-weight: 900;

    line-height: 1;

    letter-spacing: -2px;

    color: ${textColor};

    white-space: nowrap;

  }



  .cash-subprice {

    display: block;

    width: 100%;

    text-align: center;

    font-size: 27px;

    font-weight: 900;

    line-height: 1;

    letter-spacing: 0;

    margin-top: 1px;

    color: ${textColor};

    white-space: nowrap;

  }



  /* ===================================================

     KM

  \=================================================== */



  .dp-item {
    display: flex;
    align-items: baseline;
    gap: 10px;
    white-space: nowrap;
  }

  .dp-value {
    font-size: 42px;
    font-weight: 900;
    line-height: 1;
    letter-spacing: -1.5px;
    color: ${textColor};
    white-space: nowrap;
  }

  .km-item {

    display: flex;

    align-items: baseline;

    gap: 10px;

    white-space: nowrap;

  }



  /* ===================================================

     DIVIDER

  \=================================================== */



  .divider {

    position: absolute;

    z-index: 5;

    top: ${dividerTop}px;

    left: 170px;

    right: 170px;

    height: 1px;

    background: rgba(0, 0, 0, .17);

  }


  /* Dynamic typography: selected font color + opposite-color outer glow */
  .hero, .year-inline {
    -webkit-text-stroke: 0.75px ${textStroke};
    text-shadow:
      0 0 2px ${textStroke},
      0 0 5px ${textStroke},
      0 0 10px ${textStroke};
    paint-order: stroke fill;
  }

  .spec-row, .spec-label, .spec-value, .dp-value,
  .price-item, .price-values, .price-main, .cash-subprice {
    -webkit-text-stroke: 0.35px ${textStroke};
    text-shadow:
      0 0 2px ${textStroke},
      0 0 5px ${textStroke},
      0 0 9px ${textStroke};
    paint-order: stroke fill;
  }
</style>

</head>



<body>

  <div class="cover">



    <img

      class="source"

      src="${esc(sourceImageUrl)}"

    />



    <div class="header-block">

      <div
        class="hero"
        id="balanced-meta-hero"
        data-words="${esc(heroWords.join(" "))}"
        data-year="${esc(year)}"
      ></div>

    </div>



    <div class="spec-row">



      <div class="price-item">



        <span class="spec-label">

          ${esc(priceLabel)}

        </span>



        <div class="price-values">



          <span class="price-main">

            ${esc(mainPrice)}

          </span>



          ${

            cashPrice

              ? `

                <span class="cash-subprice">

                  CASH ${esc(cashPrice)}

                </span>

              `

              : ""

          }



        </div>



      </div>

      ${
        dp
          ? `
            <div class="dp-item">
              <span class="spec-label">DP MULAI</span>
              <span class="dp-value">${esc(dp)}</span>
            </div>
          `
          : ""
      }

      <div class="km-item">



        <span class="spec-label">

          KM

        </span>



        <span class="spec-value">

          ${esc(km)}

        </span>



      </div>



    </div>



    <div class="divider"></div>



  </div>

<script>
(async function () {
  const hero = document.getElementById("balanced-meta-hero");
  if (!hero) return;

  if (document.fonts && document.fonts.load) {
    await document.fonts.load('800 94px "Archivo"');
    await document.fonts.ready;
  }

  const words = (hero.dataset.words || "").trim().split(/\\s+/).filter(Boolean);
  const year = hero.dataset.year || "";
  if (!words.length) return;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const BASE_SIZE = 94;
  const MIN_SIZE = 54;
  const MAX_WIDTH = 918;
  const LETTER_SPACING = -2;

  function measure(text) {
    ctx.font = "800 " + BASE_SIZE + 'px "Archivo", Arial';
    return Math.max(1, ctx.measureText(text).width +
      Math.max(0, text.length - 1) * LETTER_SPACING);
  }

  const candidates = [];
  function makePartitions(start, current, lineCount) {
    if (current.length === lineCount) {
      if (start === words.length) candidates.push([...current]);
      return;
    }
    const remaining = lineCount - current.length;
    for (let end = start + 1; end <= words.length - remaining + 1; end++) {
      current.push(words.slice(start, end).join(" "));
      makePartitions(end, current, lineCount);
      current.pop();
    }
  }

  const fullWidth = measure(words.join(" "));
  const minLineCount = fullWidth <= MAX_WIDTH ? 1 : 2;
  for (let count = minLineCount; count <= Math.min(3, words.length); count++) {
    makePartitions(0, [], count);
  }

  let best = null;
  for (const lines of candidates) {
    const widths = lines.map(measure);
    // Match each line's rendered width to the shortest line, capped at 85% canvas.
    const targetWidth = Math.min(MAX_WIDTH, Math.min(...widths));
    const sizes = widths.map(width => BASE_SIZE * targetWidth / width);
    if (sizes.some(size => size < MIN_SIZE)) continue;
    const score = targetWidth - (lines.length - 1) * 2;
    if (!best || score > best.score) best = { lines, sizes, score };
  }

  if (!best) {
    const line = words.join(" ");
    const width = measure(line);
    best = { lines: [line], sizes: [Math.max(MIN_SIZE, Math.min(BASE_SIZE, MAX_WIDTH * BASE_SIZE / width))] };
  }

  hero.replaceChildren();
  best.lines.forEach((line, index) => {
    const row = document.createElement("div");
    row.className = "hero-line";
    row.style.setProperty("--line-size", String(best.sizes[index]) + "px");

    line.split(" ").forEach((word, wordIndex) => {
      if (wordIndex) row.appendChild(document.createTextNode(" "));
      const span = document.createElement("span");
      span.textContent = word;
      if (year && word === year) span.className = "year-inline";
      row.appendChild(span);
    });

    hero.appendChild(row);
  });
  hero.dataset.layoutReady = "true";
})();
</script>

</body>

</html>

`;

}
