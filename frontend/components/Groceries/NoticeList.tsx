// Above this many items the list folds, so a long one never pushes the groceries away.
const MAX_OPEN = 8;

type NoticeListProps = { label: string; items: string[] };

// One part of the generate notice: "label: a, b", or a folded list with its count.
const NoticeList = ({ label, items }: NoticeListProps) => {
    if (items.length === 0) return null;
    if (items.length <= MAX_OPEN) return <p>{label}: {items.join(', ')}</p>;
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
