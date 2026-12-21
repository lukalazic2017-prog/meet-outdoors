import { MapContainer, Marker, TileLayer } from "react-leaflet";
import { useNavigate } from "react-router-dom";
import "leaflet/dist/leaflet.css";

// The map and its styles are loaded only when the location tab is open.
export default function HostProfileMap({ center, hostPosition, places }) {
  const navigate = useNavigate();
  return (
    <MapContainer center={center} zoom={hostPosition ? 12 : 7}
      scrollWheelZoom={false} className="hostLeaflet">
      <TileLayer attribution="&copy; OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {hostPosition && <Marker position={hostPosition} />}
      {places.map(place => <Marker key={place.id}
        position={[Number(place.latitude), Number(place.longitude)]}
        eventHandlers={{click: () => navigate("/explore/" + place.id)}} />)}
    </MapContainer>
  );
}
