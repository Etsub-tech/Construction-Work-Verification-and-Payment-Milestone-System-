import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { getPhotoProjects, getPhotoMilestones, getPhotos, getPhotoUrl, uploadPhoto } from "../services/api";
import { PageHeader } from "../components/Ui";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Addis_Ababa" }).format(new Date());

// NFR-03: shrink photos to 1 MB or less before sending.
async function compress(file) {
  const LIMIT = 1024 * 1024;
  if (!file.type.startsWith("image/") || file.size <= LIMIT) return file;
  const img = await createImageBitmap(file);
  let side = 2048, quality = 0.85, blob;
  do {
    const scale = Math.min(1, side / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (quality > 0.6) quality -= 0.1; else side = Math.round(side * 0.8);
  } while (blob.size > LIMIT);
  return blob;
}

function Item({ photo }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made, current = true;
    getPhotoUrl(photo.id).then((u) => { made = u; if (current) setUrl(u); else URL.revokeObjectURL(u); })
      .catch(() => current && setFailed(true));
    return () => { current = false; if (made) URL.revokeObjectURL(made); };
  }, [photo.id]);

  return (
    <div className="photo">
      {!url ? <div className="ph" />
        : photo.mime.startsWith("video/") ? <video src={url} controls style={{ width: "100%" }} />
        : <img src={url} alt={photo.description} />}
      <p>{failed ? "Could not load. " : ""}{photo.description}<br />{photo.takenOn} · {photo.uploadedBy}</p>
    </div>
  );
}

export default function SitePhotos({ canUpload = false }) {
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [milestones, setMilestones] = useState([]);
  const [milestoneId, setMilestoneId] = useState("");
  const [takenOn, setTakenOn] = useState(today());
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState([]);
  const [failed, setFailed] = useState([]); // kept so they can be retried
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    getPhotoProjects().then((p) => { setProjects(p); if (p[0]) setProjectId(String(p[0].id)); })
      .catch((e) => setMessage(e.message));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    let current = true;
    setPhotos([]); setMilestoneId("");
    Promise.all([getPhotos(projectId), getPhotoMilestones(projectId)])
      .then(([p, m]) => { if (current) { setPhotos(p); setMilestones(m); } })
      .catch((e) => current && setMessage(e.message));
    return () => { current = false; };
  }, [projectId]);

  // Each item carries its own details, so a retry sends exactly the same thing.
  async function send(items) {
    setBusy(true); setMessage("Uploading...");
    const stillFailed = [];
    for (const item of items) {
      try { await uploadPhoto(item.details, await compress(item.file)); }
      catch (e) { stillFailed.push({ ...item, error: e.message }); }
    }
    setFailed(stillFailed);
    setMessage(stillFailed.length ? `${stillFailed.length} file(s) did not upload.` : "Uploaded.");
    if (!stillFailed.length) setDescription("");
    try { setPhotos(await getPhotos(projectId)); } catch (e) { setMessage(e.message); }
    setBusy(false);
  }

  function handleFiles(e) {
    const files = [...e.target.files];
    e.target.value = "";
    if (!description.trim()) return setMessage("Write a short description first.");
    send([...failed, ...files.map((file) => ({
      file,
      details: { projectId, milestoneId, takenOn, description: description.trim(), uploadKey: `${Date.now()}-${Math.random().toString(36).slice(2)}` },
    }))]);
  }

  const groups = [...new Set(photos.map((p) => p.milestone || "General project photos"))];

  return (
    <>
      <PageHeader eyebrow="PROJECT EVIDENCE" title="Site photos" />

      <section className="card field">
        <div className="form-grid">
          <div><label>Project</label>
            <select value={projectId} disabled={busy} onChange={(e) => { setProjectId(e.target.value); setMessage(""); }}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          {canUpload && (<>
            <div><label>Milestone</label>
              <select value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
                <option value="">Whole project</option>
                {milestones.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div><label>Photo date</label><input type="date" value={takenOn} max={today()} onChange={(e) => setTakenOn(e.target.value)} /></div>
          </>)}
        </div>

        {canUpload && (<>
          <label>Short description</label>
          <textarea maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} />
          <label className="dropzone">
            <Upload size={20} />
            <b>{busy ? "Uploading..." : "Tap to choose photos or short videos"}</b>
            <span className="tiny">JPG, PNG, MP4 or WebM</span>
            <input type="file" accept="image/png,image/jpeg,video/mp4,video/webm" multiple disabled={busy || !projectId} onChange={handleFiles} />
          </label>
        </>)}
        <p className="small" role="status">{message}</p>
        {failed.map((f) => <p className="tiny" key={f.details.uploadKey}>{f.file.name}: {f.error}</p>)}
        {failed.length > 0 && <button className="btn btn-primary" disabled={busy} onClick={() => send(failed)}>Retry</button>}
      </section>

      {!photos.length && <p className="muted small">No photos yet.</p>}
      {groups.map((g) => (
        <div key={g}>
          <div className="card-head plain"><h2>{g}</h2></div>
          <div className="photo-grid">
            {photos.filter((p) => (p.milestone || "General project photos") === g).map((p) => <Item key={p.id} photo={p} />)}
          </div>
        </div>
      ))}
    </>
  );
}
