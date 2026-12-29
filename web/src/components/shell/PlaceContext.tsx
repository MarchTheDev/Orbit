import { createContext, useContext, type ReactNode } from 'react';
import type { Page } from '../../types';
import { placeOf } from '../../data/places';

interface PlaceValue {
  page: Page;
  onNavigate: (page: Page) => void;
}

const PlaceContext = createContext<PlaceValue | null>(null);

/** Tells every page head where it is, so the pages do not have to be told. */
export function PlaceProvider({ page, onNavigate, children }: PlaceValue & { children: ReactNode }) {
  return <PlaceContext.Provider value={{ page, onNavigate }}>{children}</PlaceContext.Provider>;
}

/**
 * The title of a page.
 *
 * Where a place has several rooms, their names are the title: the one you are
 * in is lit, and the others are one press away. A page on its own gets a plain
 * heading.
 */
export function PageTitle({ children }: { children: string }) {
  const place = useContext(PlaceContext);
  const rooms = place ? placeOf(place.page).rooms : [];
  if (!place || rooms.length < 2) return <h1>{children}</h1>;
  return (
    <>
      <h1 className="sr-only">{children}</h1>
      <nav className="orbit-rooms" aria-label={placeOf(place.page).label}>
        {rooms.map((room) => (
          <button
            key={room.page}
            type="button"
            aria-current={room.page === place.page ? 'page' : undefined}
            onClick={() => place.onNavigate(room.page)}
          >
            {room.label}
          </button>
        ))}
      </nav>
    </>
  );
}
