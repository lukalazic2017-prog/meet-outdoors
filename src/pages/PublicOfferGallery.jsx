import { responsivePhoto } from "../utils/responsivePhoto";
import React from "react";

/** Shared accommodation, service and rental header. The original detail
 * pages still own their gallery/lightbox state and reservation behavior. */
export default function PublicOfferGallery({ photos, title, category, location, summary, onOpen }) {
  return <section className="publicOfferGallery" aria-label="Pregled ponude">
    <header className="publicOfferHeading">
      <span className="publicKicker">{category}</span>
      <h1>{title}</h1>
      <div className="publicOfferMeta"><span>⌖ {location || "Lokacija po dogovoru"}</span><strong>{summary}</strong></div>
    </header>
    <div className={`publicGalleryMosaic galleryCount${Math.min(photos.length,3)}`}>
      {photos.slice(0,3).map((photo,index) => <button key={`${photo}-${index}`} type="button" className={`publicGalleryImage photo${index}`} onClick={() => onOpen(index)} aria-label={`Otvori fotografiju ${index+1}`}><img {...responsivePhoto(photo,[480,800,1200,1600],index===0?"(max-width: 760px) 100vw, 66vw":"33vw")} loading={index===0?"eager":"lazy"} decoding="async" fetchPriority={index===0?"high":"auto"} alt={`${title} – fotografija ${index+1}`} /></button>)}
      {photos.length > 1 && <button type="button" className="publicGalleryAll" onClick={() => onOpen(0)}>▦ Sve fotografije · {photos.length}</button>}
    </div>
  </section>;
}
