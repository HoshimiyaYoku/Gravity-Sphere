"""Build the original Observatoire display digits. Requires fonttools 4.69.1 only for authoring."""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path

# Straight cuts, open counters and flat shoulders stay legible on a small illuminated register.
digits = [
    'M152 0 48 110 48 626 152 736 448 736 552 626 552 110 448 0Z M212 112 388 112 418 148 418 588 388 624 212 624 182 588 182 148Z',
    'M92 0 92 96 246 106 246 590 95 532 95 645 282 736 382 736 382 106 515 96 515 0Z',
    'M48 0 48 233 135 325 417 434 417 589 386 624 213 624 181 589 181 509 48 509 48 630 153 736 451 736 550 630 550 391 477 318 183 200 183 115 550 115 550 0Z',
    'M144 0 42 103 42 223 175 223 175 148 211 112 390 112 421 148 421 278 379 320 213 320 213 431 378 431 412 465 412 589 377 624 207 624 176 592 176 521 47 521 47 632 151 736 447 736 545 635 545 448 472 375 554 293 554 105 450 0Z',
    'M335 0 335 151 22 151 22 281 296 736 467 736 467 262 565 262 565 151 467 151 467 0Z M146 262 335 262 335 577Z',
    'M146 0 44 106 44 215 176 215 176 149 213 113 385 113 419 147 419 318 385 352 58 352 58 736 532 736 532 623 187 623 187 465 452 465 552 367 552 106 449 0Z',
    'M154 0 48 108 48 626 152 736 449 736 542 640 542 544 414 544 414 594 384 624 214 624 181 589 181 427 239 457 455 457 552 361 552 105 451 0Z M215 112 387 112 419 146 419 311 385 346 213 346 181 313 181 146Z',
    'M124 0 124 102 400 618 179 618 179 529 49 529 49 736 551 736 551 620 270 76 270 0Z',
    'M146 0 43 104 43 296 123 376 54 446 54 635 154 736 446 736 546 635 546 446 477 376 557 296 557 104 454 0Z M210 110 390 110 425 145 425 285 390 320 210 320 175 285 175 145Z M220 432 380 432 413 465 413 593 380 626 220 626 187 593 187 465Z',
]
digits.append(digits[6])
builder = FontBuilder(1000, isTTF=True)
glyphs, metrics, cmap = {}, {}, {}
for key, path in [('.notdef',''), *enumerate(digits),
                  ('.','M60 0 60 125 186 125 186 0Z'),
                  (',','M54 -106 85 0 54 0 54 125 184 125 184 0 126 -106Z'),
                  ('+','M44 318 44 426 248 426 248 633 354 633 354 426 558 426 558 318 354 318 354 109 248 109 248 318Z'),
                  ('-','M66 312 66 425 534 425 534 312Z')]:
    pen = TTGlyphPen(None)
    parse_path(path, pen)
    glyph = pen.glyph()
    if key == 9:
        for i,(x,y) in enumerate(glyph.coordinates):
            glyph.coordinates[i] = 600-x,736-y
    name = '.notdef' if not path else 'uni%04X' % ord(str(key))
    if path:
        cmap[ord(str(key))] = name
    glyphs[name] = glyph
    metrics[name] = (246 if key in ('.',',') else 600, min((p[0] for p in glyph.coordinates), default=0))
builder.setupGlyphOrder(list(glyphs))
builder.setupCharacterMap(cmap)
builder.setupGlyf(glyphs)
builder.setupHorizontalMetrics(metrics)
builder.setupHorizontalHeader(ascent=875, descent=-125)
builder.setupNameTable({'familyName':'Observatoire GS','styleName':'Regular','psName':'ObservatoireGS-Regular',
    'fullName':'Observatoire GS Regular','copyright':'Gravity Sphere contributors 2026',
    'licenseDescription':'CC BY-SA 4.0','licenseInfoURL':'https://creativecommons.org/licenses/by-sa/4.0/'})
builder.setupOS2(sTypoAscender=875,sTypoDescender=-125,usWinAscent=875,usWinDescent=125)
builder.setupPost()
builder.font['head'].created = builder.font['head'].modified = 3880310400
builder.save(Path(__file__).resolve().parents[1]/'src/art/observatoire.ttf')
