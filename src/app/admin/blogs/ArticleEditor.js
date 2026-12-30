"use client";

import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import StoryContent from "@/app/component/Banner/StoryContent";
import { parseBannerStory } from "@/lib/bannerStory";
import styles from "./blogs.module.css";

export default function ArticleEditor({ value = "", onChange }) {
    const lastValueRef = useRef(null);
    const editor = useEditor({
        extensions: [
            StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
            Highlight,
        ],
        content: { type: "doc", content: [{ type: "paragraph" }] },
        immediatelyRender: false,
        onUpdate: ({ editor: currentEditor }) => {
            const nextValue = currentEditor.getText().trim()
                ? JSON.stringify(currentEditor.getJSON())
                : "";
            lastValueRef.current = nextValue;
            onChange?.(nextValue);
        },
    });

    useEffect(() => {
        if (!editor || value === lastValueRef.current) return;
        editor.commands.setContent(parseBannerStory(value), { emitUpdate: false });
        lastValueRef.current = value;
    }, [editor, value]);

    const tools = [
        { label: "H1", title: "Heading 1", active: editor?.isActive("heading", { level: 1 }), action: () => editor?.chain().focus().toggleHeading({ level: 1 }).run() },
        { label: "H2", title: "Heading 2", active: editor?.isActive("heading", { level: 2 }), action: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
        { label: "H3", title: "Heading 3", active: editor?.isActive("heading", { level: 3 }), action: () => editor?.chain().focus().toggleHeading({ level: 3 }).run() },
        { label: "P", title: "Paragraph", active: editor?.isActive("paragraph"), action: () => editor?.chain().focus().setParagraph().run() },
        { label: "B", title: "Bold", active: editor?.isActive("bold"), action: () => editor?.chain().focus().toggleBold().run() },
        { label: "I", title: "Italic", active: editor?.isActive("italic"), action: () => editor?.chain().focus().toggleItalic().run() },
        { label: "S", title: "Strikethrough", active: editor?.isActive("strike"), action: () => editor?.chain().focus().toggleStrike().run() },
        { label: "Highlight", title: "Highlight", active: editor?.isActive("highlight"), action: () => editor?.chain().focus().toggleHighlight().run() },
        { label: "</>", title: "Code block", active: editor?.isActive("codeBlock"), action: () => editor?.chain().focus().toggleCodeBlock().run() },
        { label: "• List", title: "Bullet list", active: editor?.isActive("bulletList"), action: () => editor?.chain().focus().toggleBulletList().run() },
        { label: "1. List", title: "Numbered list", active: editor?.isActive("orderedList"), action: () => editor?.chain().focus().toggleOrderedList().run() },
        { label: "Quote", title: "Block quote", active: editor?.isActive("blockquote"), action: () => editor?.chain().focus().toggleBlockquote().run() },
        { label: "Divider", title: "Horizontal divider", active: false, action: () => editor?.chain().focus().setHorizontalRule().run() },
        { label: "Undo", title: "Undo", active: false, disabled: !editor?.can().undo(), action: () => editor?.chain().focus().undo().run() },
        { label: "Redo", title: "Redo", active: false, disabled: !editor?.can().redo(), action: () => editor?.chain().focus().redo().run() },
    ];
    const document = editor?.getJSON();
    const hasText = Boolean(editor?.getText().trim());

    return (
        <div className={styles.articleEditor}>
            <div className={styles.editorToolbar} role="toolbar" aria-label="Article formatting">
                {tools.map((tool) => (
                    <button
                        key={tool.label}
                        type="button"
                        title={tool.title}
                        aria-label={tool.title}
                        aria-pressed={Boolean(tool.active)}
                        className={`${styles.editorButton} ${tool.active ? styles.editorButtonActive : ""}`}
                        disabled={!editor || tool.disabled}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={tool.action}
                    >
                        {tool.label}
                    </button>
                ))}
                <span className={styles.editorTip}>Select text to format</span>
            </div>
            <div className={styles.editorSurface}>
                <EditorContent editor={editor} />
            </div>
            <div className={styles.editorFooter}>
                <span>{editor?.getText().length || 0} characters</span>
                <span>Use headings to organize longer articles.</span>
            </div>
            <div className={styles.articlePreview}>
                <div className={styles.previewHeading}>
                    <span>Preview</span>
                    <small>Reader view</small>
                </div>
                {hasText ? (
                    <div className={styles.previewContent}>
                        <StoryContent content={JSON.stringify(document)} />
                    </div>
                ) : (
                    <p className={styles.previewEmpty}>Your article preview will appear here as you write.</p>
                )}
            </div>
        </div>
    );
}
