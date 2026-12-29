// PROTOTYPE (never merged): the File-menu dialogs' shared layout (Mike, 12/28), first built for Open/Import
// (open-import-dialog.tsx, 12/27) and now shared with Save (save-dialog.tsx): the shared header, tabs on the left,
// the palette on the right (its pointer at the selected tab, its header with the tab's icon, title and description),
// and a footer under it. The Welcome dialog's palette styling (intro-dialog.scss, .open-import-*).
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalOverlay } from "@chakra-ui/react"
import { clsx } from "clsx"
import React, { useLayoutEffect, useRef, useState } from "react"

import CloseModalIcon from "./close-modal-icon.svg"

export interface IPaletteTab<Id extends string> {
  id: Id
  title: string
  // the palette header's description; draft copy for content design
  description: string
  // drawn in the tab and, as the Welcome's palette, at the start of the palette header (Mike, 12/27)
  icon: (className: string) => React.ReactNode
}

interface IProps<Id extends string> {
  isOpen: boolean
  onClose: () => void
  title: React.ReactNode
  headerIcon: string
  className: string
  testId: string        // the dialog's; its Close button is `${testId}-close`
  idPrefix: string      // the tabs' and panel's ids and test ids: `${idPrefix}-tab-<id>`, `${idPrefix}-panel`
  sectionLabel: string
  tablistLabel: string
  tabs: IPaletteTab<Id>[]
  tabId: Id
  onTabChange: (id: Id) => void
  children: React.ReactNode   // the selected tab's panel
  footer: React.ReactNode
  extra?: React.ReactNode     // more dialogs stacked on this one (the Google stand-ins)
  overlay?: React.ReactNode   // drawn in the dialog box, over everything in it (Share's toast)
  height?: number             // the dialog's; 589px, the Welcome's, unless a dialog needs less (Share)
}

export function PaletteTabsDialog<Id extends string>(props: IProps<Id>) {
  const {
    isOpen, onClose, title, headerIcon, className, testId, idPrefix, sectionLabel, tablistLabel, tabs, tabId,
    onTabChange, children, footer, extra, overlay, height = 589
  } = props
  const tab = tabs.find(t => t.id === tabId) ?? tabs[0]
  const selectedTabRef = useRef<HTMLButtonElement | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const paletteRef = useRef<HTMLDivElement>(null)
  const [pointerTop, setPointerTop] = useState<number>()

  // the palette's pointer aims at the middle of the selected tab (as the Welcome dialog's; offsetTop, so the modal's
  // opening scale animation doesn't skew it)
  useLayoutEffect(() => {
    if (!isOpen) return
    const measure = () => {
      const tabEl = selectedTabRef.current
      const palette = paletteRef.current
      if (!tabEl || !palette) return
      setPointerTop(tabEl.offsetTop + tabEl.offsetHeight / 2 - palette.offsetTop)
    }
    measure()
    const frame = requestAnimationFrame(measure) // the portal's content can take a frame to lay out
    document.fonts?.ready.then(measure)
    return () => cancelAnimationFrame(frame)
  }, [isOpen, tabId])

  function handleTabKeyDown(e: React.KeyboardEvent, index: number) {
    const count = tabs.length
    let next: number | undefined
    switch (e.key) {
      case "ArrowDown": next = (index + 1) % count; break
      case "ArrowUp": next = (index - 1 + count) % count; break
      case "Home": next = 0; break
      case "End": next = count - 1; break
    }
    if (next != null) {
      e.preventDefault()
      onTabChange(tabs[next].id)
      tabRefs.current[next]?.focus()
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} isCentered closeOnOverlayClick={false} size="xs"
      // focus starts on the selected tab (Mike, 12/27)
      initialFocusRef={selectedTabRef}
    >
      <ModalOverlay/>
      <ModalContent className={clsx("intro-dialog open-import-dialog", className)} data-testid={testId}
        w="760px" maxW="760px" h={`${height}px`}
      >
        <div className="chakra-modal__header codap-modal-header-v3 intro-dialog-header">
          <img className="intro-dialog-header-icon" src={headerIcon} alt=""/>
          <ModalHeader as="h2" className="codap-header-title-v3 with-icon" p={0} flex="1" boxShadow="none">
            {title}
          </ModalHeader>
          <button type="button" className="intro-dialog-close" aria-label="Close" onClick={onClose}
            data-testid={`${testId}-close`}
          >
            <CloseModalIcon aria-hidden="true" focusable="false"/>
          </button>
        </div>
        <ModalBody className="intro-dialog-body" p={0}>
          <section className="intro-dialog-explore palette open-import-explore" aria-label={sectionLabel}>
            <div className="intro-dialog-nav">
              <div className="intro-dialog-tabs" role="tablist" aria-orientation="vertical" aria-label={tablistLabel}>
                {tabs.map((t, i) => {
                  const selected = t.id === tab.id
                  return (
                    <button key={t.id} type="button" role="tab" id={`${idPrefix}-tab-${t.id}`}
                      ref={el => {
                        tabRefs.current[i] = el
                        if (selected) selectedTabRef.current = el
                      }}
                      className={clsx("intro-dialog-tab", { selected })}
                      aria-selected={selected} aria-controls={`${idPrefix}-panel`} tabIndex={selected ? 0 : -1}
                      onClick={() => onTabChange(t.id)} onKeyDown={e => handleTabKeyDown(e, i)}
                      data-testid={`${idPrefix}-tab-${t.id}`}
                    >
                      {t.icon("intro-dialog-tab-icon")}
                      <span className="intro-dialog-tab-label" data-label={t.title}>{t.title}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <div ref={paletteRef} className="intro-dialog-palette-wrapper">
              {pointerTop != null &&
                <div className="intro-dialog-palette-pointer" aria-hidden="true" style={{ top: pointerTop }}/>
              }
              <div className="intro-dialog-palette">
                <div className="intro-dialog-palette-header">
                  {tab.icon("intro-dialog-palette-icon")}
                  <span className="intro-dialog-palette-title">{tab.title}</span>
                  <span className="intro-dialog-palette-divider" aria-hidden="true"/>
                  <span id={`${idPrefix}-panel-description`} className="intro-dialog-palette-description">
                    {tab.description}
                  </span>
                </div>
                <div className="open-import-panel" id={`${idPrefix}-panel`} role="tabpanel"
                  aria-labelledby={`${idPrefix}-tab-${tab.id}`} aria-describedby={`${idPrefix}-panel-description`}
                >
                  {children}
                </div>
              </div>
            </div>
          </section>
        </ModalBody>
        {/* the action buttons sit below the palette, in a footer (Mike, 12/27). It stays on every tab, with or without
            a button, so the palette keeps its size. */}
        <ModalFooter className="intro-dialog-footer open-import-footer">
          {footer}
        </ModalFooter>
        {overlay}
      </ModalContent>
      {extra}
    </Modal>
  )
}
