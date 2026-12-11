function parseInline(text) {
    const parts = text.split(/(\*\*.+?\*\*|==.+?==|\*.+?\*)/g);

    return parts.filter(Boolean).map((part) => {
        if (part.startsWith("**") && part.endsWith("**")) {
            return { type: "text", text: part.slice(2, -2), marks: [{ type: "bold" }] };
        }
        if (part.startsWith("==") && part.endsWith("==")) {
            return { type: "text", text: part.slice(2, -2), marks: [{ type: "highlight" }] };
        }
        if (part.startsWith("*") && part.endsWith("*")) {
            return { type: "text", text: part.slice(1, -1), marks: [{ type: "italic" }] };
        }
        return { type: "text", text: part };
    });
}

function parseLegacyStory(value) {
    const blocks = value
        .replace(/\r\n/g, "\n")
        .split(/\n\s*\n+/)
        .map((block) => block.trim())
        .filter(Boolean);

    const content = blocks.map((block) => {
        const lines = block.split("\n");
        const heading = block.match(/^(#{1,3})\s+(.+)$/);

        if (heading) {
            return {
                type: "heading",
                attrs: { level: heading[1].length },
                content: parseInline(heading[2]),
            };
        }

        if (lines.every((line) => /^[-*•]\s+/.test(line))) {
            return {
                type: "bulletList",
                content: lines.map((line) => ({
                    type: "listItem",
                    content: [{
                        type: "paragraph",
                        content: parseInline(line.replace(/^[-*•]\s+/, "")),
                    }],
                })),
            };
        }

        if (lines.every((line) => /^\d+[.)]\s+/.test(line))) {
            return {
                type: "orderedList",
                attrs: { start: Number(lines[0].match(/^\d+/)[0]) },
                content: lines.map((line) => ({
                    type: "listItem",
                    content: [{
                        type: "paragraph",
                        content: parseInline(line.replace(/^\d+[.)]\s+/, "")),
                    }],
                })),
            };
        }

        if (lines.every((line) => /^>\s?/.test(line))) {
            return {
                type: "blockquote",
                content: [{
                    type: "paragraph",
                    content: lines.flatMap((line, index) => [
                        ...(index ? [{ type: "hardBreak" }] : []),
                        ...parseInline(line.replace(/^>\s?/, "")),
                    ]),
                }],
            };
        }

        return {
            type: "paragraph",
            content: lines.flatMap((line, index) => [
                ...(index ? [{ type: "hardBreak" }] : []),
                ...parseInline(line),
            ]),
        };
    });

    return {
        type: "doc",
        content: content.length ? content : [{ type: "paragraph" }],
    };
}

export function parseBannerStory(value) {
    if (typeof value !== "string" || !value) {
        return { type: "doc", content: [{ type: "paragraph" }] };
    }

    try {
        const document = JSON.parse(value);
        if (document?.type === "doc" && Array.isArray(document.content)) {
            return document;
        }
    } catch {
        // Existing banner content is plain text or lightweight Markdown.
    }

    return parseLegacyStory(value);
}
