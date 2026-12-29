// PROTOTYPE (never merged): a new-tab link's text with the open-link icon glued to its last word (Mike, 12/23), so
// when the text wraps the icon always moves with the word before it and never starts a line by itself. Browsers allow
// a line break between text and an inline icon; the nowrap span takes that break away (and only that one: the link's
// other words still wrap normally).

// open-link-icon.svg's one path, split in two (Mike, 12/25) so the arrow can move on its own: on hover, keyboard focus
// and press, the link’s arrow moves 1px up and 1px right (_modal-chrome.scss modal-link). Drawn here rather than
// imported, so the build's SVG optimizer can't merge the paths back together.
const kOpenLinkBox = "M5,21 C4.44666667,21 3.97666667,20.8033333 3.59,20.41 C3.20333333,20.0166667 3.00666667," +
  "19.5466667 3,19 L3,5 C3,4.44666667 3.19666667,3.97666667 3.59,3.59 C3.98333333,3.20333333 4.45333333," +
  "3.00666667 5,3 L10,3 L10,5 L5,5 L5,19 L19,19 L19,14 L21,14 L21,19 C21,19.5466667 20.8033333,20.0166667 20.41," +
  "20.41 C20.0166667,20.8033333 19.5466667,21 19,21 L5,21 Z"
const kOpenLinkArrow = "M9.7,15.7 L8.3,14.3 L17.6,5 L14,5 L14,3 L21,3 L21,10 L19,10 L19,6.4 L9.7,15.7 Z"

export function OpenLinkIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="#006C8E" aria-hidden="true" focusable="false">
      <path d={kOpenLinkBox}/>
      <path className="open-link-icon-arrow" d={kOpenLinkArrow}/>
    </svg>
  )
}

interface IProps {
  text: string
  iconClassName: string
}

export function OpenLinkText({ text, iconClassName }: IProps) {
  const lastWordStart = text.search(/\S+\s*$/)
  const head = lastWordStart > 0 ? text.slice(0, lastWordStart) : ""
  const lastWord = lastWordStart >= 0 ? text.slice(lastWordStart) : text
  return (
    <>
      {head}
      <span style={{ whiteSpace: "nowrap" }}>
        {lastWord}
        <OpenLinkIcon className={iconClassName}/>
      </span>
    </>
  )
}
