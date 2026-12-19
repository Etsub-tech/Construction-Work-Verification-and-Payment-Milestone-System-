import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { getSitePhotos } from "../services/api";
import { PageHeader, StatusBadge } from "../components/Ui";

export default function SitePhotos() {
  const [data, setData] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [description, setDescription] = useState("");

  useEffect(() => { getSitePhotos().then((d) => { setData(d); setPhotos(d.photos); }); }, []);
  if (!data) return <p className="muted">Loading...</p>;

  // Show the chosen files straight away. The real upload is added with the backend.
  function handleFiles(e) {
    const added = [...e.target.files].map((file, i) => ({
      id: Date.now() + i, caption: description || file.name, url: URL.createObjectURL(file),
    }));
    setPhotos([...photos, ...added]);
    setDescription("");
  }

  return (
    <>
      <PageHeader eyebrow="PROJECT EVIDENCE" title="Site photos" />

      <section className="card field">
        <div className="form-grid">
          <div><label>Milestone</label>
            <select>{data.milestones.map((m) => <option key={m}>{m}</option>)}</select>
          </div>
          <div><label>Photo date</label><input type="date" defaultValue="2025-05-22" /></div>
        </div>
        <label>Short description</label>
        <textarea placeholder="What progress do these photos show?" value={description} onChange={(e) => setDescription(e.target.value)} />

        <label className="dropzone">
          <Upload size={20} />
          <b>Tap to choose several photos</b>
          <span className="tiny">or drag and drop here · JPG or PNG</span>
          <input type="file" accept="image/png, image/jpeg" multiple onChange={handleFiles} />
        </label>
      </section>

      <div className="card-head plain">
        <div><h2>{data.current.title}</h2><p className="muted small">{data.current.date} · {photos.length} photos</p></div>
        <StatusBadge status={data.current.status} />
      </div>
      <div className="photo-grid">
        {photos.map((p) => (
          <div className="photo" key={p.id}>
            {p.url ? <img src={p.url} alt={p.caption} /> : <div className="ph" style={{ backgroundImage: 'url("/site.jpg")', backgroundSize: "cover" }} />}
            <p>{p.caption}</p>
          </div>
        ))}
      </div>
    </>
  );
}
