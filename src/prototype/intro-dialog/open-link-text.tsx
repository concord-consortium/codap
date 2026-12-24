// PROTOTYPE (never merged): a new-tab link's text with the open-link icon glued to its last word (Mike, 12/23), so
// when the text wraps the icon always moves with the word before it and never starts a line by itself. Browsers allow
// a line break between text and an inline icon; the nowrap span takes that break away (and only that one: the link's
// other words still wrap normally).
import OpenLinkIcon from "./open-link-icon.svg"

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
        <OpenLinkIcon className={iconClassName} aria-hidden="true" focusable="false"/>
      </span>
    </>
  )
}
