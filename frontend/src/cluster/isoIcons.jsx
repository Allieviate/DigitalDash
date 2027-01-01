/*
 * Warning telltales, drawn to ISO 7000.
 *
 * These replace icons drawn by hand. The hand-drawn set was not
 * broken - every lamp had its own - but it did not survive panel
 * size. Rendered at 56px and measured, the check-engine and oil
 * symbols closed up into blobs: they were thin outlines of
 * complicated silhouettes, and the 2.8 stroke swallowed the interior
 * space that made them readable. Six attempts at redrawing the engine
 * by eye produced six things that looked like a movie camera.
 *
 * The standard symbols solve that by being the shapes drivers already
 * know from every other car, drawn properly. 0640 is the real
 * check-engine block.
 *
 * Every symbol is a 200x200 drawing painted in currentColor, so Lamp
 * sets `color` and the icon takes its severity's amber or red with no
 * per-icon work. ISO's grey registration frames and the editor
 * metadata are stripped.
 *
 * The number against each is the ISO 7000 reference - the thing to
 * search for if one needs replacing. All CC0 or public domain.
 */

import React from 'react';

/** Every ISO 7000 symbol is drawn on this canvas. */
export const ISO_VIEWBOX = 200;

/** ISO 7000 ref 0640 - check engine / malfunction indicator */
const IsoMilIcon = () => (
  <>
    <path d="m30.34 87.191c0-3.866 3.134-7 7-7h6.0762c3.866 0 7-3.134 7-7v-3.161c0-3.866 3.134-7 7-7h57.01c3.866 0 7 3.134 7 7v3.161c0 3.866 3.134 7 7 7h20.462c3.866 0 7 3.134 7 7v3.8963c0 3.866 3.134 7 7 7h0.77725c3.866 0 7-3.134 7-7v-11.819c0-3.01 2.44-5.45 5.45-5.45 2.2464 0.06763 4.1987 1.562 4.8507 3.7127l5.1398 15.283c1.1747 3.4928 1.7737 7.1533 1.7737 10.838v19.298c0 3.685-0.59905 7.3455-1.7737 10.838l-5.1398 15.283c-0.65198 2.1507-2.6044 3.6451-4.8507 3.7127-3.01 0-5.45-2.44-5.45-5.45v-11.819c0-3.866-3.134-7-7-7h-0.77725c-3.866 0-7 3.134-7 7v18.509c0 3.866-3.134 7-7 7h-69.469c-1.8565 0-3.637-0.7375-4.9497-2.0502l-18.226-18.226c-1.3128-1.3128-3.0932-2.0502-4.9497-2.0502h-14.041c-3.866 0-7-3.134-7-7 0.04704-14.835 0.06388-29.67 0.08693-44.505z" fill="none" stroke="currentColor" strokeWidth="8" />
    <path d="m55.339 43.033v8h18.746v11.996h26.5v-11.996h18.744v-8z" />
    <path d="m30.315 103.47h-13.926v29.254l-6-6v-26.12l-2.2695-2.2695v-23.849l8.2695-8.2695v29.254h13.938z" />
  </>
);

/** ISO 7000 ref 0248 - oil pressure */
const IsoOilIcon = () => (
  <>
    <path d="m11.951 58.867-7.8086 29.146 37.898 14.066v31.008h87.648l41.787-50.451 8.5128-2.6846 4.5655 4.7681 5.6618-6.8803-8.6347-8.8313-19.051 8.0307-48.686 12.508-7.9551-7.957h-22.289v-10.064h11.26v-10h-32.52v10h11.26v10.064h-21.561v-7.8418zm6.8164 13.197 23.273 8.6367v10.713l-25.883-9.6074zm138.24 13.243-32.018 37.78h-72.947v-31.498h49.707l9.2441 9.2441z" />
    <path d="m187.69 101.34c0.25907 2.5987 0.33343 5.3253 1.6038 7.6787 1.0182 1.9309 1.5768 4.2267 1.06 6.3859-0.50729 1.6344-1.8645 2.9226-3.3876 3.6356-1.207 0.46222-2.5574 0.39771-3.8147 0.21508-1.6372-0.43101-3.0079-1.677-3.798-3.1513-0.77169-1.6722-0.4754-3.6262 0.0322-5.331 0.58637-1.5982 1.5551-3.0653 1.815-4.7768 0.50649-2.3923 0.35025-4.8876 1.005-7.2505 0.29081-0.984 1.0024-2.0868 2.159-2.0582 0.60118-0.0108 1.5162-0.0935 2.1286 0.67862 0.84419 0.86479 1.0108 2.4669 1.1966 3.9738z" />
  </>
);

/** ISO 7000 ref 0246 - coolant temperature */
const IsoTempIcon = () => (
  <>
    <path d="m36.834 144.91c-1.971 0.01401-3.7808 0.30574-5.4473 0.74218v11.652c2.036-0.83323 3.7629-1.359 5.4629-1.3828 2.6385 0.05709 5.1369 1.0853 8.4082 2.5703 3.2971 1.4968 7.3897 3.4749 12.615 3.5156l0.0625 0.00196 0.0625-0.00196c5.3385-0.0799 9.5347-2.0588 12.852-3.5664 3.2891-1.495 5.6999-2.4862 8.084-2.5195 2.6385 0.05709 5.1369 1.0853 8.4082 2.5703 3.2971 1.4968 7.3897 3.4749 12.615 3.5156l0.062499 0.00196 0.0625-0.00196c5.3386-0.0799 9.5347-2.0588 12.852-3.5664 3.2891-1.495 5.7018-2.4862 8.0859-2.5195 2.6378 0.05749 5.1377 1.0856 8.4082 2.5703 3.2971 1.4968 7.3878 3.4769 12.613 3.5176h0.0625l0.0625-0.00196c5.3385-0.0798 9.5367-2.0588 12.854-3.5664 3.2891-1.495 5.6999-2.4862 8.084-2.5195 1.7996 0.03894 3.5508 0.55468 5.5098 1.334v-11.605c-1.6578-0.42054-3.4512-0.7076-5.4004-0.73828l-0.0625-0.00195h-0.0625c-5.2305 0.0372-9.3253 2.0195-12.621 3.5176-3.27 1.4864-5.7645 2.5153-8.4024 2.5703-2.3847-0.0349-4.7997-1.0279-8.0898-2.5215-3.3178-1.5062-7.5123-3.4805-12.846-3.5644l-0.0625-0.00195h-0.0625c-5.2306 0.0372-9.3253 2.0195-12.621 3.5176-3.27 1.4864-5.7645 2.5153-8.4023 2.5703-2.3847-0.0349-4.8017-1.0279-8.0918-2.5215-3.3179-1.5062-7.5103-3.4825-12.844-3.5664h-0.12695c-5.2305 0.0372-9.3253 2.0195-12.621 3.5176-3.27 1.4864-5.7625 2.5153-8.4004 2.5703-2.3847-0.0349-4.8017-1.0279-8.0918-2.5215-3.3179-1.5062-7.5123-3.4825-12.846-3.5664h-0.125z" />
    <path d="m36.418 112.63-0.064453 0.00195c-7.2067 0.052-12.978 2.8462-17.967 5.1484-0.1665 0.07684-0.3176 0.14104-0.48242 0.21679v11.99c1.7869-0.7291 3.5056-1.4867 5.0918-2.2188 4.9848-2.3005 9.0605-4.0842 13.373-4.1328 4.6618 0.0909 8.8707 1.9195 13.838 4.209 4.9905 2.3002 10.759 5.0915 17.959 5.1484h0.12695c2.476-0.03761 4.7724-0.39446 6.9375-0.91407a25.576 25.576 0 0 1-0.80664-6.1582 25.576 25.576 0 0 1 0.60547-5.2266c-2.2674 0.76189-4.4954 1.2491-6.8398 1.293-4.312-0.0515-8.3925-1.8345-13.379-4.1328-5.0114-2.3099-10.929-5.1044-18.33-5.2227l-0.0625-0.00195zm127.27 0-0.06445 0.00195c-7.2067 0.052-12.978 2.8462-17.967 5.1484-4.966 2.2918-9.169 4.1202-13.832 4.207-2.2746-0.02717-4.4925-0.55349-6.8047-1.3652a25.576 25.576 0 0 1 0.56055 5.2988 25.576 25.576 0 0 1-0.80273 6.1406c2.1896 0.54756 4.5159 0.9118 7.0254 0.93164h0.12695c7.407-0.11248 13.326-2.9125 18.336-5.2246 4.9878-2.3019 9.0654-4.0843 13.381-4.1309 4.6585 0.0929 8.8638 1.9188 13.828 4.207 1.4607 0.67326 3.0144 1.3723 4.625 2.0488v-12.029c-0.00666-0.00307-0.01286-0.00474-0.01953-0.00781-5.0114-2.3099-10.929-5.1064-18.33-5.2246l-0.0625-0.00195z" />
    <rect x="92.396" y="21.053" width="15.208" height="107.56" rx="7.604" ry="7.604" />
    <circle cx="100" cy="125.92" r="13.217" />
    <g stroke="currentColor" strokeWidth="11">
      <path d="m100 46.891h42.77" />
      <path d="m100 94.454h42.77" />
      <path d="m100 70.673h42.77" />
    </g>
  </>
);

/** ISO 7000 ref 0247 - battery charging system */
const IsoBattIcon = () => (
  <>
    <g fill="none">
      <rect x="20.763" y="61.377" width="158.47" height="88.983" stroke="currentColor" strokeWidth="10" />
    </g>
    <rect x="41.525" y="44.64" width="25.636" height="16.737" />
    <rect x="132.84" y="44.64" width="25.636" height="16.737" />
    <g stroke="currentColor" strokeWidth="8">
      <path d="m36.726 96.362h31.568" />
      <path d="m131.71 96.362h31.568" />
      <path d="m147.49 112.15v-31.568" />
    </g>
  </>
);

/** ISO 7000 ref 0239 - brake system warning */
const IsoBrakeIcon = () => (
  <>
    <g fill="none">
      <circle cx="100" cy="100" r="55.836" stroke="currentColor" strokeWidth="5" />
    </g>
    <rect x="94.915" y="58.898" width="10.169" height="65.572" rx="5.0847" ry="5.0847" />
    <circle cx="100" cy="137.71" r="5.0847" />
    <path d="m150.27 49.731a71.091 71.091 0 0 1 20.822 50.269 71.091 71.091 0 0 1-20.822 50.269" fill="none" stroke="currentColor" strokeWidth="10" />
    <path d="m49.731 150.27a71.091 71.091 0 0 1 0-100.54" fill="none" stroke="currentColor" strokeWidth="10" />
  </>
);

/** ISO 7000 ref 1407 - anti-lock braking system */
const IsoAbsIcon = () => (
  <>
    <g fill="none">
      <g stroke="currentColor">
        <path d="m149.99 50a70.711 70.711 0 0 1 20.711 50 70.711 70.711 0 0 1-20.711 50" strokeWidth="10" />
        <path d="m49.983 150a70.711 70.711 0 0 1 0-100" strokeWidth="10" />
        <circle cx="99.986" cy="100" r="55.431" strokeWidth="5" />
      </g>
    </g>
    <path d="m117.05 107.2 5.3423-0.78951q0.4823 4.0885 1.9477 6.0059 1.484 1.9174 3.9882 1.9174 2.6526 0 3.9882-1.6918 1.3541-1.72 1.3541-4.0039 0-1.4662-0.57504-2.4813-0.55649-1.0433-1.9663-1.8046-0.96459-0.50754-4.3963-1.8046-4.4148-1.6636-6.1956-4.0885-2.5042-3.4118-2.5042-8.318 0-3.158 1.1686-5.8931 1.1872-2.7633 3.3946-4.2013 2.226-1.438 5.3609-1.438 5.1197 0 7.6982 3.4118 2.597 3.4118 2.7268 9.1075l-5.4907 0.36656q-0.35244-3.1862-1.5211-4.5679-1.1501-1.4098-3.4688-1.4098-2.3929 0-3.747 1.4944-0.87184 0.95869-0.87184 2.5659 0 1.4662 0.81619 2.5095 1.0388 1.3252 5.0455 2.7633 4.0068 1.438 5.9174 2.9888 1.9292 1.5226 3.0051 4.2013 1.0944 2.6505 1.0944 6.5698 0 3.5528-1.2985 6.6544t-3.6728 4.6243q-2.3744 1.4944-5.9174 1.4944-5.1568 0-7.9208-3.6092-2.7639-3.6374-3.3019-10.574zm-26.025-27.887h10.87q3.2277 0 4.8044 0.42295 1.5953 0.39475 2.8381 1.6918 1.2614 1.297 2.0961 3.4682 0.83473 2.1429 0.83473 4.8216 0 2.9043-1.0388 5.3292-1.0202 2.4249-2.7825 3.6374 2.4857 1.0997 3.8212 3.7502 1.3356 2.6505 1.3356 6.2315 0 2.8197-0.87184 5.4984-0.85329 2.6505-2.3558 4.2577-1.484 1.579-3.6729 1.9456-1.3727 0.22558-6.6223 0.28197h-9.2563zm5.4907 6.88v9.5587h3.5987q3.2091 0 3.9882-0.14098 1.4098-0.25377 2.2074-1.4662 0.81619-1.2407 0.81619-3.2426 0-1.9174-0.7049-3.1016-0.68633-1.2125-2.059-1.4662-0.81619-0.14098-4.6931-0.14098zm0 16.439v11.053h5.0826q2.968 0 3.7656-0.25377 1.2243-0.33836 1.9848-1.6354 0.77908-1.3252 0.77908-3.5246 0-1.861-0.59359-3.158t-1.7251-1.8892q-1.113-0.59213-4.86-0.59213zm-8.4216 18.018h-5.973l-2.3744-9.3895h-10.87l-2.2445 9.3895h-5.8246l10.592-41.336h5.8061zm-10.11-16.354-3.7471-15.339-3.6729 15.339z" />
  </>
);

/** ISO 7000 ref 2108 - airbag / restraint system */
/** ISO 7000 ref 2410 - seatbelt. A seated figure with the belt
 * running shoulder to opposite hip.
 *
 * THE BELT IS A GAP, not a band. Everything in these icons paints in
 * currentColor, so a strap drawn over the body would merge with it
 * and vanish. Cutting the torso into two pieces with a diagonal
 * space between them leaves the belt reading as the lens colour
 * showing through - which is exactly what the real lens does, the
 * symbol being masked out of the colour rather than printed on it.
 *
 * Drawn bold because it renders at about 28px in the telltale row;
 * the fine buckle detail of the full ISO mark disappears there.
 */
const IsoSeatbeltIcon = () => (
  <>
    <circle cx="72" cy="38" r="22" />
    {/* torso above the belt */}
    <path d="M48 74 h42 l-30 46 h-12 a6 6 0 0 1 -6 -6 v-34 a6 6 0 0 1 6 -6 z" />
    {/* torso below the belt, and the thigh */}
    <path d="M104 74 h10 a6 6 0 0 1 6 6 v46 h22 a10 10 0 0 1 0 20 h-94
             a6 6 0 0 1 -6 -6 v-8 a6 6 0 0 1 6 -6 h18 z" />
    {/* the shin, completing the seated L */}
    <path d="M48 146 h20 v36 a10 10 0 0 1 -20 0 z" />
  </>
);

const IsoAirbagIcon = () => (
  <>
    <g>
      <circle cx="75.3" cy="53.328" r="36.5" />
      <circle cx="141.33" cy="42.859" r="15.5" />
      <path d="m50.618 106.22-27.456 38.967c-3.261 4.6275-2.153 11.022 2.4746 14.283 4.6272 3.2596 11.021 2.1518 14.281-2.4746l19.782-28.074a8 8 163.21 0 1 9.4401-2.8476l27.053 10.525-11.224-30.605-22.091-4.6085a12 12 158.48 0 0-12.26 4.8353z" />
      <path d="m102.73 100.36a36.5 36.5 0 0 1-9.3887 3.4414l22.625 61.693h10.652l-23.889-65.135z" />
      <path d="m147.83 90.248c2.8445-4.7816 2.9219-10.73 0.20313-15.584-2.7188-4.8543-7.8293-7.8942-13.393-7.9668-5.5633-0.07263-10.753 2.8336-13.598 7.6152l-11.786 19.785 13.844 37.749z" />
      <path d="m184.83 47.102-29.449 17.67a36.5 36.5 0 0 1 5.1426 8.5762l24.307-14.584v-11.662z" />
    </g>
  </>
);

/** ISO 7000 ref 3600 - signal / transmission - the ECU data link.
 * Replaced ref 3442 (an integrated circuit), which needed forty paths
 * for its pins and a gear, and at 56px collapsed into a dashed smudge.
 * This is six shapes with 6-13 unit strokes and survives the size. */
const IsoEcuIcon = () => (
  <>
    <path d="m100 189.3v-106.46" stroke="currentColor" strokeLinecap="round" strokeWidth="13" />
    <circle cx="100" cy="82.839" r="18.008" stroke="currentColor" strokeLinecap="round" strokeWidth="6" />
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="10">
    <path d="m159.04 24.37a83.907 78.113 0 0 1 24.866 55.503 83.907 78.113 0 0 1-24.593 55.251" />
    <path d="m141.12 43.173a57 53 0 0 1 15.876 36.7 57 53 0 0 1-16.114 36.928" />
    <path d="m40.959 24.37a83.907 78.113 0 0 0-24.866 55.503 83.907 78.113 0 0 0 24.593 55.251" />
    <path d="m58.876 43.173a57 53 0 0 0-15.876 36.7 57 53 0 0 0 16.114 36.928" />
    </g>
  </>
);

/** ISO 7000 ref 0245 - fuel level. Not a band telltale: this is the
 * marker at the foot of the fuel edge gauge. Of the pumps in the
 * library it is the plain one - 1541 carries a D for diesel, 0641 a
 * plus, 0237 a prohibition slash, 3452 waves and 1394 a thermometer. */
const IsoFuelIcon = () => (
  <>
    <g fill="none">
    <g stroke="currentColor" strokeWidth="10">
    <path d="m38.305 171.82v-138.16c0-2.3996 1.9318-4.3314 4.3314-4.3314h62.337c2.3996 0 4.3314 1.9318 4.3314 4.3314v138.16" />
    <path d="m38.305 84.414h71" />
    <path d="m26.559 171.82h94.492" />
    <path d="m157.64 55.626 9.4547 80.332c0.51043 4.2911-0.51199 8.6243-2.8865 12.235-4.4493 6.7648-12.811 9.8081-20.567 7.4859-7.7567-2.3222-13.07-9.4595-13.123-17.556l-0.0532-37.547c-2e-4 -8.9258-7.2356-16.161-16.161-16.161" />
    </g>
    </g>
    <path d="m125.21 23.179v10.102c3.3851 1.4714 6.7715 2.9434 11.189 6.3945 4.418 3.4511 9.8683 8.8808 13.15 15.35 3.2821 6.4688 4.3957 13.976 5.5098 21.482l18.377-8.5a81.074 81.074 0 0 0-48.227-44.828z" />
  </>
);

/* ISO 7000 ref 0276 - direction indicator.
 *
 * One arrow, mirrored, rather than two drawings. A left and a right
 * that were drawn separately would be free to disagree, and a pair of
 * turn arrows that are not each other's mirror image is the kind of
 * thing nobody can unsee once noticed.
 *
 * The notch where head meets tail is at 78/122 on both, so the tail
 * is exactly the middle third of the head's base. */
const ARROW_D = 'M170 100 L110 44 L110 78 L30 78 L30 122 L110 122 L110 156 Z';

/** ISO 7000 ref 0276 - direction indicator, right */
export const IsoTurnRightIcon = () => <path d={ARROW_D} />;

/** ISO 7000 ref 0276 - direction indicator, left */
export const IsoTurnLeftIcon = () => (
  <g transform="translate(200,0) scale(-1,1)"><path d={ARROW_D} /></g>
);

/* ISO 7000 refs 0083 and 0082 - dipped and main beam.
 *
 * The two symbols differ in exactly one thing: whether the rays run
 * level or slope down. So the lamp body is shared and only the rays
 * are drawn twice, which makes the difference between them the only
 * thing either definition talks about.
 *
 * Rays are stroked, not filled, and the parent group sets fill rather
 * than stroke - so each ray says so itself. A ray that inherited the
 * group's fill and declared no stroke would draw nothing at all, the
 * same way the oil and airbag telltales once did. */
const BeamBody = () => <path d="M78 36 C 18 36, 18 164, 78 164 Z" />;

const BeamRays = ({ dy }) => (
  <g stroke="currentColor" strokeWidth="13" strokeLinecap="round" fill="none">
    {[52, 83, 114, 145].map((y) => (
      <path key={y} d={`M96 ${y} L176 ${y + dy}`} />
    ))}
  </g>
);

/** ISO 7000 ref 0083 - dipped beam (low beam): rays slope down */
export const IsoLowBeamIcon = () => (
  <>
    <BeamBody />
    <BeamRays dy={22} />
  </>
);

/** ISO 7000 ref 0082 - main beam (high beam): rays run level */
export const IsoHighBeamIcon = () => (
  <>
    <BeamBody />
    <BeamRays dy={0} />
  </>
);

/* An ISO symbol for an HTML layout, rather than an SVG canvas.
 *
 * `IsoSymbol` in chrome.jsx positions itself with a transform inside
 * the cluster's own SVG - x, y and a scale factor against the 200-unit
 * box. The Default Layout's warning panel is divs, so it needs a
 * symbol that sizes itself in pixels and sits in the flow like any
 * other element.
 *
 * Same symbols, same currentColor contract. The colour comes from CSS
 * rather than a prop, so a lit lamp is one `color` change and every
 * fill and stroke inside follows - the outlined symbols keep their
 * own `fill="none"`, which is why forcing a fill here would flatten
 * them to blobs.
 */
export const IsoLampGlyph = ({ icon, size = 28, title }) => {
  const Sym = ISO_LAMP_ICONS[icon];
  if (!Sym) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${ISO_VIEWBOX} ${ISO_VIEWBOX}`}
      fill="currentColor"
      role="img"
      aria-label={title}
      data-iso-icon={icon}
      style={{ display: 'block' }}
    >
      <Sym />
    </svg>
  );
};

/* ISO 7000 ref 0632 - service / maintenance required.
 *
 * The fourteenth drawable symbol, and it had to be drawn rather than
 * pulled from the cleaned library: only these components live in the
 * repo, and the other 161 symbols exist nowhere now.
 *
 * Handle and jaw are both stroked arcs and lines rather than a filled
 * outline, because a spanner drawn as a filled silhouette at 28px
 * closes up into a blob - which is what happened to the old
 * hand-drawn check-engine icon.
 *
 * The jaw's gap faces away from the handle. That sounds obvious and
 * is the one thing that makes it read as a spanner rather than as a
 * lollipop: a gap on the handle side looks like a break in the
 * drawing.
 */
export const IsoServiceIcon = () => (
  <g stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round">
    {/* handle, running down-left from the jaw */}
    <path d="M58 150 L128 80" strokeWidth="26" />
    {/* open jaw: 290 degrees of a ring, leaving a 70 degree mouth
        centred up-right, on the axis the handle points along */}
    <path d="M169.5 54.8 A 30 30 0 1 1 145.2 30.5" strokeWidth="22" />
  </g>
);

/* Keyed by the catalogue's own icon names, so LAMP_CATALOGUE
 * needs no change and nothing has to stay in step by hand.
 *
 * `fuel` is the one key here that is not a band telltale - the edge
 * gauge's marker draws from the same map, through the same IsoSymbol,
 * so a symbol never has to be defined twice to appear in two places. */
export const ISO_LAMP_ICONS = {
  mil: IsoMilIcon,
  oil: IsoOilIcon,
  temp: IsoTempIcon,
  batt: IsoBattIcon,
  brake: IsoBrakeIcon,
  abs: IsoAbsIcon,
  airbag: IsoAirbagIcon,
  ecu: IsoEcuIcon,
  fuel: IsoFuelIcon,
  turn_left: IsoTurnLeftIcon,
  turn_right: IsoTurnRightIcon,
  low_beam: IsoLowBeamIcon,
  high_beam: IsoHighBeamIcon,
  service: IsoServiceIcon,
  seatbelt: IsoSeatbeltIcon,
};
