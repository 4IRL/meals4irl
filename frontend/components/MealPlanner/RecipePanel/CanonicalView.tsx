import { useEffect, useState } from 'react';

import { recipesAPI } from '@/api/recipesAPI';

interface CanonicalViewProps {
    recipeId: number;
}

function CanonicalView({ recipeId }: CanonicalViewProps) {
    const [text, setText] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        setText(null);
        setError(null);

        recipesAPI
            .getRecipeCanonical(recipeId)
            .then((canonical) => {
                if (!cancelled) setText(canonical);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : 'Failed to load canonical recipe.');
                }
            });

        return () => {
            cancelled = true;
        };
    }, [recipeId]);

    if (error) {
        return <p className="text-red-400" role="alert">{error}</p>;
    }

    if (text === null) {
        return <p className="text-gray-400">Loading canonical view…</p>;
    }

    return (
        <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-sm text-gray-300">{text}</pre>
    );
}

export default CanonicalView;
