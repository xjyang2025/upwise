// The essay editor's parts, and the smaller editor used for the essay in a mixed homework.
import React, { useEffect, useRef } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";
import CharacterCount from "@tiptap/extension-character-count";
import Placeholder from "@tiptap/extension-placeholder";
import { Icon } from "./ui";
import { useT } from "../lib/i18n";

export const essayExtensions = (placeholder: string) => [StarterKit.configure({ heading: { levels: [2, 3] } }), Underline, Highlight, CharacterCount, Placeholder.configure({ placeholder })];
export const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0); // same rule as the server

/** Starts from `html`, then only reports changes. `onChange` also runs once at the start, with the word count. */
export default function EssayBox({ html, locked, onChange }: { html: string; locked: boolean; onChange: (html: string, words: number, typed: boolean) => void }) {
  const t = useT();
  const cb = useRef(onChange); cb.current = onChange;
  const editor = useEditor({
    extensions: essayExtensions(t("Start writing here…")), content: html, editable: !locked,
    onCreate: ({ editor }) => cb.current(editor.getHTML(), countWords(editor.getText()), false),
    onUpdate: ({ editor }) => cb.current(editor.getHTML(), countWords(editor.getText()), true),
  });
  useEffect(() => { editor?.setEditable(!locked, false); }, [locked, editor]);
  return (
    <div>
      <Toolbar editor={editor} disabled={locked} />
      <div className={`essay-box px-card paper prose-essay p-4 sm:p-6 ${locked ? "opacity-80" : ""}`}><EditorContent editor={editor} /></div>
    </div>
  );
}

export function Toolbar({ editor, disabled }: { editor: Editor | null; disabled: boolean }) { const t = useT();
  if (!editor) return null;
  const B = ({ on, active, label, children }: { on: () => void; active?: boolean; label: string; children: React.ReactNode }) =>
    <button type="button" aria-label={label} title={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={on} className={`grid h-9 min-w-9 place-items-center pxc border-2 px-2 text-sm font-semibold transition-transform active:translate-y-px ${active ? "border-primary bg-primary-soft text-primary-ink" : "border-edge bg-surface hover:bg-sunken"} disabled:opacity-50`}>{children}</button>;
  const c = () => editor.chain().focus();
  return (
    <div data-tour="write-tools" className="mb-2 flex flex-wrap gap-1 card-flat p-1.5" role="toolbar" aria-label={t("Formatting")}>
      <B label="Bold" on={() => c().toggleBold().run()} active={editor.isActive("bold")}>B</B>
      <B label="Italic" on={() => c().toggleItalic().run()} active={editor.isActive("italic")}><i>I</i></B>
      <B label="Underline" on={() => c().toggleUnderline().run()} active={editor.isActive("underline")}><u>U</u></B>
      <B label="Highlight" on={() => c().toggleHighlight().run()} active={editor.isActive("highlight")}><mark>H</mark></B>
      <B label="Heading" on={() => c().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })}>H2</B>
      <B label="Bulleted list" on={() => c().toggleBulletList().run()} active={editor.isActive("bulletList")}>•</B>
      <B label="Numbered list" on={() => c().toggleOrderedList().run()} active={editor.isActive("orderedList")}>1.</B>
      <B label="Quote" on={() => c().toggleBlockquote().run()} active={editor.isActive("blockquote")}><span className="font-display font-extrabold text-lg leading-none">“</span></B>
      <B label="Undo" on={() => c().undo().run()}><Icon name="back" size={14} /></B>
      <B label="Redo" on={() => c().redo().run()}><Icon name="arrow" size={14} /></B>
    </div>
  );
}
