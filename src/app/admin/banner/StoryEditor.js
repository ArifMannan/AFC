"use client";

import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import StoryContent from "@/app/component/Banner/StoryContent";
import { parseBannerStory } from "@/lib/bannerStory";
import styles from "./banner.module.css";

export default function StoryEditor({ value = "", onChange }) {
    const lastValueRef = useRef(null);
    const editor = useEditor({
        extensions: [
            StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
            Highlight,
        ],
        content: { type: "doc", content: [{ type: "paragraph" }] },
        immediatelyRender: false,
        onUpdate: ({ editor: currentEditor }) => {
            const nextValue = JSON.stringify(currentEditor.getJSON());
            lastValueRef.current = nextValue;
            onChange?.({ target: { value: nextValue } });
        },
    });

    useEffect(() => {
        if (!editor || value === lastValueRef.current) return;
        editor.commands.setContent(parseBannerStory(value), { emitUpdate: false });
        lastValueRef.current = value;
    }, [editor, value]);

    const tools = [
        {
            label: "H1",
            title: "Heading 1",
            active: editor?.isActive("heading", { level: 1 }),
            action: () => editor?.chain().focus().toggleHeading({ level: 1 }).run(),
        },
        {
            label: "H2",
            title: "Heading 2",
            active: editor?.isActive("heading", { level: 2 }),
            action: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
        },
        {
            label: "H3",
            title: "Heading 3",
            active: editor?.isActive("heading", { level: 3 }),
            action: () => editor?.chain().focus().toggleHeading({ level: 3 }).run(),
        },
        {
            label: "B",
            title: "Bold",
            active: editor?.isActive("bold"),
            action: () => editor?.chain().focus().toggleBold().run(),
        },
        {
            label: "I",
            title: "Italic",
            active: editor?.isActive("italic"),
            action: () => editor?.chain().focus().toggleItalic().run(),
        },
        {
            label: "Highlight",
            title: "Highlight",
            active: editor?.isActive("highlight"),
            action: () => editor?.chain().focus().toggleHighlight().run(),
        },
        {
            label: "• List",
            title: "Bullet list",
            active: editor?.isActive("bulletList"),
            action: () => editor?.chain().focus().toggleBulletList().run(),
        },
        {
            label: "1. List",
            title: "Numbered list",
            active: editor?.isActive("orderedList"),
            action: () => editor?.chain().focus().toggleOrderedList().run(),
        },
        {
            label: "Quote",
            title: "Block quote",
            active: editor?.isActive("blockquote"),
            action: () => editor?.chain().focus().toggleBlockquote().run(),
        },
    ];

    const story = editor?.getJSON();

    return (
        <div className={styles.storyEditor}>
            <div className={styles.editorToolbar} role="toolbar" aria-label="Story formatting">
                {tools.map((tool) => (
                    <button
                        key={tool.label}
                        type="button"
                        title={tool.title}
                        aria-label={tool.title}
                        aria-pressed={Boolean(tool.active)}
                        className={`${styles.editorButton} ${tool.active ? styles.editorButtonActive : ""}`}
                        disabled={!editor}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={tool.action}
                    >
                        {tool.label}
                    </button>
                ))}
            </div>
            <div className={styles.editorSurface}>
                <EditorContent editor={editor} />
            </div>
            <div className={styles.storyPreview}>
                <span className={styles.previewLabel}>Live preview</span>
                {story?.content?.some((node) => node.content?.length) ? (
                    <div className={styles.previewContent}>
                        <StoryContent content={JSON.stringify(story)} />
                    </div>
                ) : (
                    <p className={styles.previewEmpty}>Your formatted story will appear here as you write.</p>
                )}
            </div>
            <p className={styles.editorHint}>
                Format text using the toolbar. Press Enter twice to start a new paragraph.
            </p>
        </div>
    );
}
