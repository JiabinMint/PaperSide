const fs = require('node:fs')
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib')
module.exports = async function demo(output) {
  const d = await PDFDocument.create()
  // Keep the sample and bundle cache key stable between identical builds.
  d.setCreationDate(new Date(0))
  d.setModificationDate(new Date(0))
  const roman = await d.embedFont(StandardFonts.TimesRoman),
    bold = await d.embedFont(StandardFonts.TimesRomanBold)
  const sans = await d.embedFont(StandardFonts.Helvetica),
    ink = rgb(0.1, 0.17, 0.23),
    green = rgb(0.02, 0.46, 0.41)
  for (let i = 0; i < 2; i++) {
    const p = d.addPage([560, 748])
    function txt(x, y, text, font = roman, size = 12, color = ink) {
      p.drawText(text, { x, y: 748 - y, font, size, color, lineHeight: size * 1.5 })
    }
    function line(x, y, x1, y1, color = ink, t = 0.6) {
      p.drawLine({ start: { x, y: 748 - y }, end: { x: x1, y: 748 - y1 }, color, thickness: t })
    }
    txt(47, 48, 'MARGIN     /     READING NOTES', sans, 9, green)
    txt(455, 48, 'EXAMPLE    0' + (i + 1), sans, 9, green)
    line(47, 60, 513, 60, green)
    txt(47, 113, i ? 'A Small Test for a Big Claim' : 'What Changes Across Domains?', bold, 28)
    txt(47, 141, 'A worked example for reading a research paper', roman, 15)
    const paras = i
      ? [
          'A.  Hold one variable fixed',
          'Imagine a model trained on one camera. In a second set of images, the same objects appear against new backgrounds. First check whether object size has changed as well.',
          'B.  Track the denominator',
          'Count all eligible objects before counting failures. If the study reports only a percentage, keep the original count beside it in your notes.',
          'C.  Revisit the example',
          'Place a small screenshot of a failure next to the proposed explanation. What would you expect to observe if the explanation were wrong?',
        ]
      : [
          '01    The question',
          'A detector can perform well on its training distribution and still miss objects when the imaging conditions change. How can we separate a change in appearance from a change in the objects themselves?',
          '02    An example',
          'Consider two views of a single scene. The object and its position stay fixed. Only the contrast varies. Comparing the two predictions gives us one controlled observation.',
          '03    What to record',
          'Write down what was held constant, what was changed, and how the output was measured. A useful margin note distinguishes a prediction from an observation.',
        ]
    for (let j = 0; j < 3; j++) {
      let y = [201, 350, 578][j]
      txt(47, y, paras[j * 2], bold, 17)
      let s = ''
      for (let w of paras[j * 2 + 1].split(' ')) {
        if (roman.widthOfTextAtSize(s + w, 13) > 451) {
          txt(47, (y += 21), s, roman, 13)
          s = ''
        }
        s += w + ' '
      }
      txt(47, y + 21, s, roman, 13)
    }
    p.drawRectangle({ x: 47, y: 231, width: 466, height: 84, color: rgb(0.93, 0.96, 0.955) })
    for (let j = 0; j < 3; j++) {
      const x = 66 + j * 156
      p.drawRectangle({
        x,
        y: 256,
        width: 115,
        height: 35,
        color: rgb(1, 1, 1),
        borderColor: green,
        borderWidth: 0.7,
      })
      txt(
        x + 16,
        479,
        (i
          ? ['One variable', 'Observation', 'Explanation']
          : ['Input image', 'Contrast shift', 'Prediction'])[j],
        sans,
        11,
        green,
      )
      if (j != 2) {
        line(x + 115, 474, x + 156, 474, green)
        line(x + 150, 470, x + 156, 474, green)
        line(x + 150, 478, x + 156, 474, green)
      }
    }
    line(47, 693, 513, 693)
    txt(47, 712, 'Illustrative example only. No experimental results are reported.', sans, 9)
  }
  fs.writeFileSync(output, await d.save())
}
