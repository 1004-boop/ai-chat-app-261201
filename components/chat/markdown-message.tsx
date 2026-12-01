import type { Components, ExtraProps } from "react-markdown";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

function withoutNode<T extends ExtraProps>(props: T) {
  const { node, ...rest } = props;
  void node;
  return rest;
}

const components: Components = {
  a: (props) => (
    <a
      {...withoutNode(props)}
      className="underline underline-offset-2"
      target="_blank"
      rel="noreferrer"
    />
  ),
  p: (props) => <p {...withoutNode(props)} className="leading-6" />,
  ul: (props) => <ul {...withoutNode(props)} className="list-disc space-y-1 pl-5" />,
  ol: (props) => <ol {...withoutNode(props)} className="list-decimal space-y-1 pl-5" />,
  h1: (props) => <h3 {...withoutNode(props)} className="text-base font-semibold" />,
  h2: (props) => <h3 {...withoutNode(props)} className="text-base font-semibold" />,
  h3: (props) => <h3 {...withoutNode(props)} className="text-sm font-semibold" />,
  h4: (props) => <h3 {...withoutNode(props)} className="text-sm font-semibold" />,
  h5: (props) => <h3 {...withoutNode(props)} className="text-sm font-semibold" />,
  h6: (props) => <h3 {...withoutNode(props)} className="text-sm font-semibold" />,
  blockquote: (props) => (
    <blockquote {...withoutNode(props)} className="border-l-2 border-assistant-foreground/30 pl-3" />
  ),
  pre: (props) => (
    <pre {...withoutNode(props)} className="overflow-x-auto rounded-md bg-background/80 p-3 font-mono text-xs" />
  ),
  code: ({ className, children, ...props }) =>
    className ? (
      <code {...withoutNode(props)} className={className}>
        {children}
      </code>
    ) : (
      <code {...withoutNode(props)} className="rounded bg-background/80 px-1 py-0.5 font-mono text-[0.85em]">
        {children}
      </code>
    ),
  table: (props) => (
    <div className="overflow-x-auto">
      <table {...withoutNode(props)} className="w-full border-collapse text-left text-xs" />
    </div>
  ),
  th: (props) => <th {...withoutNode(props)} className="border border-border px-2 py-1 font-semibold" />,
  td: (props) => <td {...withoutNode(props)} className="border border-border px-2 py-1" />,
  hr: (props) => <hr {...withoutNode(props)} className="border-border" />,
};

export function MarkdownMessage({ content }: { content: string }) {
  return (
    <div className="space-y-2 break-words">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
        {content}
      </Markdown>
    </div>
  );
}
