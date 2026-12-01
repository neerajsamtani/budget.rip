import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/ui/layout";
import React from "react";
import { useLocation } from "react-router-dom";

type BoundaryProps = { resetKey: string, children: React.ReactNode };

class Boundary extends React.Component<BoundaryProps, { hasError: boolean }> {
    state = { hasError: false };

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidUpdate(prevProps: BoundaryProps) {
        if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
            this.setState({ hasError: false });
        }
    }

    render() {
        if (!this.state.hasError) return this.props.children;

        return (
            <PageContainer>
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <p>Something went wrong on this page.</p>
                    <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>Reload</Button>
                </div>
            </PageContainer>
        );
    }
}

// Without a boundary, an error while rendering unmounts the whole app and leaves a blank screen. This keeps the
// navbar usable and clears the error when the user navigates to another page.
export default function ErrorBoundary({ children }: { children: React.ReactNode }) {
    const { pathname } = useLocation();
    return <Boundary resetKey={pathname}>{children}</Boundary>;
}
