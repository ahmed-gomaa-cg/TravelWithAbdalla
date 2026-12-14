import Link from "next/link";
import {
  DataTable,
  EmptyState,
  FilterBar,
  PageHeader,
  Select,
  StatusBadge,
  Text,
  TranslationMissingBadge,
  type DataColumn,
} from "@/components/admin/ui";
import { TripRowActions } from "@/components/admin/trips/TripRowActions";
import { getAdminTranslations } from "@/lib/admin/messages";
import { getAdminSource } from "@/lib/admin/source";
import { readTripOverview } from "@/lib/admin/trips/repository";
import type { TripFilters, TripOverviewRow } from "@/lib/admin/trips/types";

type SearchParams = Promise<{ q?: string; type?: string; destination?: string; active?: string }>;

export default async function TripsPage({ searchParams }: { searchParams: SearchParams }) {
  const [source, query, t] = await Promise.all([
    getAdminSource(),
    searchParams,
    getAdminTranslations("Admin.trips"),
  ]);
  const active: TripFilters["active"] = ["active", "inactive", "all"].includes(query.active ?? "")
    ? query.active as TripFilters["active"]
    : "all";
  const filters: TripFilters = { query: query.q, type: query.type, destination: query.destination, active };
  const { rows, types, destinations } = await readTripOverview(source, filters);
  const actionCopy = {
    edit: t("edit"),
    duplicate: t("duplicate"),
    departures: t("departures"),
    publicPage: t("publicPage"),
    deactivate: t("deactivate"),
    activate: t("activate"),
    delete: t("delete"),
    confirmDeactivate: t("confirmDeactivate"),
    confirmDelete: t("confirmDelete"),
    duplicated: t("duplicated"),
  };
  const date = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { dateStyle: "medium", timeZone: "Africa/Cairo" });
  const columns: DataColumn<TripOverviewRow>[] = [
    {
      key: "trip",
      label: t("tripColumn"),
      render: (trip) => (
        <div className="grid gap-1">
          <strong>{trip.title_ar}</strong>
          <code dir="ltr" className="text-xs text-muted">{trip.slug}</code>
          <div className="flex flex-wrap gap-2">
            {trip.is_featured && <StatusBadge label={t("featured")} tone="warning" />}
            {trip.missing_translations.length > 0 && <TranslationMissingBadge label={t("translationIncomplete")} />}
          </div>
        </div>
      ),
    },
    {
      key: "classification",
      label: t("classificationColumn"),
      render: (trip) => <span>{trip.type_name}{t("separator")}{trip.destination_name}</span>,
    },
    {
      key: "status",
      label: t("statusColumn"),
      render: (trip) => <StatusBadge label={trip.is_active ? t("active") : t("inactive")} tone={trip.is_active ? "success" : "neutral"} />,
    },
    {
      key: "departure",
      label: t("departureColumn"),
      render: (trip) => trip.next_departure ? (
        <div className="grid gap-1">
          <time dateTime={trip.next_departure}>{date.format(new Date(`${trip.next_departure}T12:00:00+02:00`))}</time>
          <small className="text-muted">
            {t("capacity")}{t("separator")}{trip.next_capacity}{t("separator")}{t("reserved")}{t("separator")}{trip.next_reserved}{t("separator")}{t("remaining")}{t("separator")}{(trip.next_capacity ?? 0) - (trip.next_reserved ?? 0)}
          </small>
        </div>
      ) : <span className="text-muted">{t("noUpcomingDeparture")}</span>,
    },
    {
      key: "actions",
      label: t("actionsColumn"),
      render: (trip) => <TripRowActions id={trip.id} slug={trip.slug} active={trip.is_active} copy={actionCopy} />,
    },
  ];

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        action={<Link className="inline-flex min-h-11 items-center rounded-md bg-navy px-4" style={{ color: "#fff" }} href="/admin/trips/new">{t("createTrip")}</Link>}
      />
      <FilterBar>
        <Text label={t("searchLabel")} name="q" defaultValue={query.q ?? ""} />
        <Select label={t("typeFilter")} name="type" defaultValue={query.type ?? ""}>
          <option value="">{t("all")}</option>
          {types.map((type) => <option key={type.id} value={type.id}>{type.name_ar}</option>)}
        </Select>
        <Select label={t("destinationFilter")} name="destination" defaultValue={query.destination ?? ""}>
          <option value="">{t("all")}</option>
          {destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.name_ar}</option>)}
        </Select>
        <Select label={t("activeFilter")} name="active" defaultValue={active}>
          <option value="all">{t("all")}</option>
          <option value="active">{t("active")}</option>
          <option value="inactive">{t("inactive")}</option>
        </Select>
        <button className="min-h-11 rounded-md bg-navy px-4" style={{ color: "#fff" }} type="submit">{t("applyFilters")}</button>
        <Link className="inline-flex min-h-11 items-center justify-center rounded-md border border-line px-4" href="/admin/trips">{t("resetFilters")}</Link>
      </FilterBar>
      {rows.length > 0
        ? <DataTable columns={columns} rows={rows} getKey={(trip) => trip.id} />
        : <EmptyState title={t("emptyTitle")} body={t("emptyBody")} action={<Link className="inline-flex min-h-11 items-center rounded-md bg-navy px-4" style={{ color: "#fff" }} href="/admin/trips/new">{t("createTrip")}</Link>} />}
    </div>
  );
}
