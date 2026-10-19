import type { Dispatch, SetStateAction } from "react";

// Status setters the fetch helpers report through. Both are optional in
// BaseSetters; a caller that must always surface errors declares its own shape
// with setError required, reusing ErrorSetter.
export type LoadingSetter = Dispatch<SetStateAction<boolean>>;
export type ErrorSetter = Dispatch<SetStateAction<string | null>>;

export type BaseSetters = {
    setLoading?: LoadingSetter;
    setError?: ErrorSetter;
};
