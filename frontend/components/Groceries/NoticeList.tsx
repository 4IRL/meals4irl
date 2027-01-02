// Above this many items the list folds, so a long one never pushes the groceries away.
const MAX_OPEN = 8;
// Sentences are longer, so fewer stay open.
const MAX_OPEN_SENTENCES = 2;

type NoticeListProps = {
    label: string;
    items: string[];
    // Each item is a sentence that needs no label: shown on its own line while there are few.
    sentences?: boolean;
};

// One part of the generate notice: "label: a, b", or a folded list with its count.
const NoticeList = ({ label, items, sentences = false }: NoticeListProps) => {
    if (items.length === 0) return null;
    if (sentences && items.length <= MAX_OPEN_SENTENCES) return items.map((item, index) => <p key={index}>{item}</p>);
    if (!sentences && items.length <= MAX_OPEN) return <p>{label}: {items.join(', ')}</p>;
    return (
        <details>
            <summary className="min-h-12 py-3 cursor-pointer">{label}: {items.length} items</summary>
            <ul className="pl-4 list-disc">
                {items.map((item, index) => <li key={index}>{item}</li>)}
            </ul>
        </details>
    );
};

export default NoticeList;
