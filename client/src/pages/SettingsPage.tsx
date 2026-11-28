import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";
import React from "react";
import { SyncButton } from "../components/SyncButton";
import { useAuth } from "../contexts/AuthContext";
import CategoriesSettings from "../components/settings/CategoriesSettings";
import EventHintsSettings from "../components/settings/EventHintsSettings";
import { PageContainer, PageHeader } from "../components/ui/layout";
import { Body, H1 } from "../components/ui/typography";

export default function SettingsPage() {
    const { logout } = useAuth();
    return (
        <PageContainer>
            <PageHeader>
                <H1>Settings</H1>
                <Body className="text-muted-foreground">
                    Your categories, and the rules that suggest how to file transactions.
                </Body>
            </PageHeader>

            {/* Phones have no sidebar, so syncing and logging out live here */}
            <div className="mb-6 flex gap-2 lg:hidden">
                <SyncButton />
                <Button type="button" variant="outline" size="sm" onClick={() => logout()}>
                    <LogOut className="h-4 w-4" /> Log out
                </Button>
            </div>

            <Tabs defaultValue="categories" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="categories">Categories</TabsTrigger>
                    <TabsTrigger value="event-hints">Rules</TabsTrigger>
                </TabsList>

                <TabsContent value="categories" className="space-y-4">
                    <div className="text-sm text-muted-foreground mb-4">
                        The categories you file expenses under.
                    </div>
                    <CategoriesSettings />
                </TabsContent>

                <TabsContent value="event-hints" className="space-y-4">
                    <div className="text-sm text-muted-foreground mb-4">
                        Rules suggest a name and category in the Inbox. "Always file…" when filing adds one here.
                    </div>
                    <EventHintsSettings />
                </TabsContent>
            </Tabs>
        </PageContainer>
    );
}
