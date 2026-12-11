import { parseBannerStory } from "@/lib/bannerStory";

function renderMark(content, mark, key) {
    switch (mark.type) {
        case "bold":
            return <strong key={key}>{content}</strong>;
        case "italic":
            return <em key={key}>{content}</em>;
        case "strike":
            return <s key={key}>{content}</s>;
        case "code":
            return <code key={key}>{content}</code>;
        case "highlight":
            return <mark key={key}>{content}</mark>;
        default:
            return content;
    }
}

function renderNodes(nodes = [], keyPrefix = "story") {
    return nodes.map((node, index) => {
        const key = `${keyPrefix}-${index}`;
        if (node.type === "text") {
            return (node.marks || []).reduce(
                (text, mark, markIndex) => renderMark(text, mark, `${key}-mark-${markIndex}`),
                node.text || ""
            );
        }

        const children = renderNodes(node.content, key);
        switch (node.type) {
            case "paragraph":
                return <p key={key}>{children}</p>;
            case "heading": {
                const level = [1, 2, 3].includes(node.attrs?.level) ? node.attrs.level : 2;
                const Heading = `h${level}`;
                return <Heading key={key}>{children}</Heading>;
            }
            case "bulletList":
                return <ul key={key}>{children}</ul>;
            case "orderedList":
                return <ol key={key} start={Number.isSafeInteger(node.attrs?.start) ? node.attrs.start : undefined}>{children}</ol>;
            case "listItem":
                return <li key={key}>{children}</li>;
            case "blockquote":
                return <blockquote key={key}>{children}</blockquote>;
            case "hardBreak":
                return <br key={key} />;
            case "horizontalRule":
                return <hr key={key} />;
            case "codeBlock":
                return <pre key={key}><code>{children}</code></pre>;
            default:
                return null;
        }
    });
}

export default function StoryContent({ content }) {
    const document = parseBannerStory(content);
    return renderNodes(document.content);
}
