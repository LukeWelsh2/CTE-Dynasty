// The account settings' two tabs (/settings/*), server-safe: Profile & Team · Alert Settings, the names in
// PAGE_TITLES. Rendered in PageHeader's `nav`, so the order is kicker, title, then the tabs (I-101); the strip sits
// 16px over the first panel. The inbox stays on the bell and the public profile is a button in the profile header.
import { TabLinks } from "@/components/ui/core";
import { PAGE_TITLES } from "@/components/layout/nav-config";

export function SettingsTabs({ active }: { active: "profile" | "notifications" }) {
  return (
    <TabLinks
      className="!mb-0"
      ariaLabel="Account settings"
      active={active}
      tabs={[
        { key: "profile", label: PAGE_TITLES["/settings/profile"].title, href: "/settings/profile" },
        { key: "notifications", label: PAGE_TITLES["/settings/notifications"].title, href: "/settings/notifications" },
      ]}
    />
  );
}
