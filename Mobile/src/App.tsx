import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { App as CapacitorApp } from "@capacitor/app";
import { AppLauncher } from "@capacitor/app-launcher";
import { Browser } from "@capacitor/browser";
import type { ProductDetail, ProductSummary } from "@wabis/shared";
import {
  captureVideoImages,
  createProduct,
  createSize,
  createVariant,
  deleteImage,
  deleteProduct,
  exportCatalogBackup,
  getAdminProduct,
  getAdminProducts,
  getDeletedProducts,
  getHistory,
  getProduct,
  getProducts,
  importCatalogBackup,
  restoreProduct,
  runCleanup,
  setProductStatus,
  updateImage,
  updateInventory,
  updateProduct,
  uploadImages,
} from "./api";
import { getRuntime } from "./data/runtime";
import { isOnline, watchOnline } from "./services/device";
import { getVideoEmbedUrl } from "./services/videoUrl";
import avatarImage from "./assets/karyoly-avatar.webp";
import qrImage from "./assets/instagram-qr.svg";

function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M20.2 14.9A8.5 8.5 0 1 1 9.1 3.8a7 7 0 0 0 11.1 11.1Z" />
    </svg>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState(
    () => typeof window !== "undefined" && window.localStorage?.getItem("wabis-theme") === "dark",
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    window.localStorage?.setItem("wabis-theme", dark ? "dark" : "light");
  }, [dark]);
  return (
    <button
      className={`theme-switch ${dark ? "is-dark" : ""}`}
      type="button"
      onClick={() => setDark((value) => !value)}
      aria-pressed={dark}
      aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
    >
      <span className="theme-switch-track">
        <SunIcon />
        <MoonIcon />
      </span>
      <span className="theme-switch-thumb">{dark ? <MoonIcon /> : <SunIcon />}</span>
    </button>
  );
}

function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    void isOnline().then(setOnline);
    return watchOnline(setOnline);
  }, []);
  return online;
}

function Layout({ children }: { children: React.ReactNode }) {
  const online = useOnline();
  return (
    <div className="app-shell">
      <header className="site-header">
        <Link className="brand" to="/">
          Wabis<span>.</span>
        </Link>
        <nav>
          <NavLink to="/catalogo" className={({ isActive }) => (isActive ? "active" : undefined)}>
            Catálogo
          </NavLink>
          <NavLink to="/admin" className={({ isActive }) => (isActive ? "active" : undefined)}>
            Admin
          </NavLink>
          <ThemeToggle />
        </nav>
      </header>
      {!online && (
        <p className="notice offline-banner" role="status">
          Sin conexión: las imágenes siguen disponibles; los videos requieren internet.
        </p>
      )}
      <main>{children}</main>
      <footer>© {new Date().getFullYear()} Wabis. Todos los derechos reservados.</footer>
    </div>
  );
}

function ProductMedia({ product }: { product: ProductSummary }) {
  const embedUrl = product.videoUrl ? getVideoEmbedUrl(product.videoUrl, false) : null;
  const image = product.images[0];
  return (
    <div className="product-image">
      {image ? <img src={image.url} alt={image.alt || product.name} loading="lazy" /> : <span>Wabis</span>}
      {embedUrl && (
        <span className="video-toggle video-badge" role="img" aria-label="Este producto tiene video">
          ▶
        </span>
      )}
    </div>
  );
}

function ProductCard({ product }: { product: ProductSummary }) {
  return (
    <Link className="product-card" to={`/producto/${product.id}`}>
      <ProductMedia product={product} />
      <div className="product-card-content">
        <div className="eyebrow">{product.categories.join(" · ") || "Maxisudadera"}</div>
        <h3>{product.name}</h3>
        <strong>${product.price.toFixed(2)} MXN</strong>
        {product.availability === "sold_out" && <span className="status-pill">Agotado</span>}
      </div>
    </Link>
  );
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  );
}

const PAGE_SIZE = 6;

const INSTAGRAM_URL = "https://www.instagram.com/karyolyshop/";

function Home() {
  return (
    <section className="catalog-page">
      <div className="hero">
        <span className="hero-blob hero-blob-one" aria-hidden="true" />
        <span className="hero-blob hero-blob-two" aria-hidden="true" />
        <div className="hero-copy">
          <a className="hero-profile" href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
            <span className="story-ring">
              <img src={avatarImage} alt="KaryOly" width={64} height={64} />
            </span>
            <span>
              <strong>@karyolyshop</strong>
              <small>Tienda de maxisudaderas</small>
            </span>
          </a>
          <p className="eyebrow">Colección Wabis</p>
          <h1>Suave, amplia, muy tú.</h1>
          <p>Descubre maxisudaderas para sentirte cómoda sin dejar de expresarte.</p>
        </div>
        <a
          className="qr-badge"
          href={INSTAGRAM_URL}
          target="_blank"
          rel="noreferrer"
          aria-label="Abrir Instagram @karyolyshop"
        >
          <span className="qr-badge-card">
            <img src={qrImage} alt="Código QR de Instagram @karyolyshop" width={380} height={442} />
          </span>
          <span className="qr-badge-caption">Escanéame y síguenos ✦</span>
        </a>
        <div className="hero-actions">
          <Link className="hero-button primary" to="/catalogo">
            Ver catálogo
          </Link>
          <a className="hero-button" href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
            Síguenos en Instagram
          </a>
        </div>
      </div>
    </section>
  );
}

function Catalog() {
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (sort) params.set("sort", sort);
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    let ignore = false;
    getProducts(params)
      .then((data) => {
        if (ignore) return;
        setProducts(data.items);
        setTotalPages(data.totalPages);
      })
      .catch((reason: Error) => !ignore && setError(reason.message))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, [search, sort, page]);
  return (
    <section className="catalog-page">
      <div className="catalog-toolbar">
        <div>
          <p className="eyebrow">Catálogo</p>
          <h2>Piezas para todos los días</h2>
        </div>
      </div>
      <div className="filter-bar">
        <label className="search-field">
          <SearchIcon />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar maxisudaderas..."
            aria-label="Buscar productos"
          />
        </label>
        <select
          className="filter-select"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value);
            setPage(1);
          }}
          aria-label="Ordenar productos"
        >
          <option value="">Más recientes</option>
          <option value="price_asc">Precio menor</option>
          <option value="price_desc">Precio mayor</option>
        </select>
      </div>
      {loading && <p className="notice">Cargando catálogo...</p>}
      {error && <p className="notice error">{error}</p>}
      {!loading && !error && products.length === 0 && <p className="notice">Aún no hay productos disponibles.</p>}
      <div className="product-grid">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
      {totalPages > 1 && (
        <nav className="pagination" aria-label="Paginación del catálogo">
          <button className="ghost-button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
            Anterior
          </button>
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => (
            <button
              key={number}
              className={number === page ? "button" : "ghost-button"}
              aria-current={number === page ? "page" : undefined}
              onClick={() => setPage(number)}
            >
              {number}
            </button>
          ))}
          <button className="ghost-button" disabled={page === totalPages} onClick={() => setPage((value) => value + 1)}>
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}

async function openVideo(url: string) {
  try {
    const { completed } = await AppLauncher.openUrl({ url });
    if (completed) return;
  } catch {
    // Sin app o navegador que resuelva el enlace: se usa la pestaña del navegador.
  }
  await Browser.open({ url });
}

function ImageViewer({
  images,
  startIndex,
  onClose,
}: {
  images: ProductDetail["images"];
  startIndex: number;
  onClose: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(startIndex);
  const goTo = (target: number) => {
    const track = trackRef.current;
    if (track) track.scrollTo({ left: target * track.clientWidth, behavior: "smooth" });
  };
  useEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollTo({ left: startIndex * track.clientWidth });
  }, [startIndex]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") goTo(Math.max(0, index - 1));
      if (event.key === "ArrowRight") goTo(Math.min(images.length - 1, index + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [images.length, index, onClose]);
  useEffect(() => {
    const back = CapacitorApp.addListener("backButton", onClose);
    document.body.style.overflow = "hidden";
    return () => {
      void back.then((entry) => entry.remove());
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="image-viewer" role="dialog" aria-modal="true" aria-label="Galería de imágenes">
      <button type="button" className="viewer-close" onClick={onClose} aria-label="Cerrar">
        ✕
      </button>
      <span className="viewer-count">
        {index + 1} / {images.length}
      </span>
      <div
        ref={trackRef}
        className="viewer-track"
        onScroll={(event) => {
          const { scrollLeft, clientWidth } = event.currentTarget;
          if (clientWidth) setIndex(Math.round(scrollLeft / clientWidth));
        }}
      >
        {images.map((image) => (
          <div className="viewer-slide" key={image.id}>
            <img src={image.url} alt={image.alt || ""} />
          </div>
        ))}
      </div>
      {index > 0 && (
        <button type="button" className="viewer-nav prev" onClick={() => goTo(index - 1)} aria-label="Anterior">
          ‹
        </button>
      )}
      {index < images.length - 1 && (
        <button type="button" className="viewer-nav next" onClick={() => goTo(index + 1)} aria-label="Siguiente">
          ›
        </button>
      )}
    </div>
  );
}

function DetailVideo({ product }: { product: ProductDetail }) {
  const online = useOnline();
  if (!product.videoUrl || !getVideoEmbedUrl(product.videoUrl)) return null;
  if (!online)
    return <p className="notice">Sin conexión: el video de este producto estará disponible cuando haya internet.</p>;
  const url = product.videoUrl;
  const poster = product.images[0];
  return (
    <div className="detail-video">
      <button type="button" className="video-poster" onClick={() => openVideo(url)} aria-label="Reproducir video">
        {poster && <img src={poster.url} alt="" />}
        <span className="video-toggle video-badge">▶</span>
      </button>
    </div>
  );
}

function ProductDetailPage() {
  const { id } = useParams();
  const online = useOnline();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [error, setError] = useState("");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const closeViewer = useCallback(() => setViewerIndex(null), []);
  useEffect(() => {
    if (id)
      getProduct(id)
        .then(setProduct)
        .catch((reason: Error) => setError(reason.message));
  }, [id]);
  if (error)
    return (
      <section className="detail-page">
        <p className="notice error">{error}</p>
        <Link className="back-link" to="/catalogo">
          ← Volver al catálogo
        </Link>
      </section>
    );
  if (!product) return <p className="notice">Cargando producto...</p>;
  return (
    <section className="detail-page">
      <Link className="back-link" to="/catalogo">
        ← Volver al catálogo
      </Link>
      <div className="detail-grid">
        <div className="detail-gallery">
          <DetailVideo product={product} />
          {product.images.length ? (
            product.images.map((image, position) => (
              <button
                type="button"
                className="gallery-item"
                key={image.id}
                onClick={() => setViewerIndex(position)}
                aria-label={`Ver imagen ${position + 1} en pantalla completa`}
              >
                <img src={image.url} alt={image.alt || product.name} />
              </button>
            ))
          ) : (
            <div className="product-image large">Wabis</div>
          )}
        </div>
        <div className="detail-copy">
          <p className="eyebrow">{product.categories.join(" · ")}</p>
          <h1>{product.name}</h1>
          <p className="price">${product.price.toFixed(2)} MXN</p>
          <p>{product.description}</p>
          {product.availability === "sold_out" && <div className="notice">Actualmente agotada.</div>}
          {product.videoUrl && online && (
            <button type="button" className="button" onClick={() => openVideo(product.videoUrl!)}>
              Ver video del producto ↗
            </button>
          )}
        </div>
      </div>
      {viewerIndex !== null && <ImageViewer images={product.images} startIndex={viewerIndex} onClose={closeViewer} />}
    </section>
  );
}

function AdminProducts() {
  const flash = useLocation().state as { notice?: string } | null;
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = () =>
    getAdminProducts()
      .then((result) => setProducts(result.items))
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  useEffect(() => {
    void load();
  }, []);
  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo completar la acción.");
    }
  };
  const toggle = (product: ProductSummary) => {
    if (product.status === "active" && !window.confirm(`¿Desactivar ${product.name}?`)) return;
    return run(() => setProductStatus(product.id, product.status === "active" ? "inactive" : "active"));
  };
  const remove = (product: ProductSummary) => {
    if (!window.confirm(`¿Eliminar ${product.name}? Podrás recuperarlo durante 7 días.`)) return;
    return run(() => deleteProduct(product.id));
  };
  const active = products.filter((product) => product.status === "active" && product.availability === "available");
  const soldOut = products.filter((product) => product.status === "active" && product.availability === "sold_out");
  const inactive = products.filter((product) => product.status === "inactive");
  return (
    <section className="admin-page admin-wide">
      <p className="eyebrow">Panel privado</p>
      <div className="admin-heading">
        <h1>Productos</h1>
        <Link className="button" to="/admin/productos/nuevo">
          Nuevo producto
        </Link>
      </div>
      {flash?.notice && <p className="notice success">{flash.notice}</p>}
      <div className="chips" aria-label="Resumen de productos">
        <span>Activos: {active.length}</span>
        <span>Agotados: {soldOut.length}</span>
        <span>Inactivos: {inactive.length}</span>
      </div>
      {error && <p className="notice error">{error}</p>}
      {loading ? (
        <p className="notice">Cargando productos...</p>
      ) : products.length === 0 ? (
        <p className="notice">Aún no hay productos.</p>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Precio</th>
                <th>Disponibilidad</th>
                <th>Estado</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td>
                    <div className="admin-table-product">
                      {product.images[0] ? <img src={product.images[0].thumbnailUrl} alt="" /> : <span />}
                      <strong>{product.name}</strong>
                    </div>
                  </td>
                  <td>${product.price.toFixed(2)}</td>
                  <td>{product.availability === "sold_out" ? "Agotado" : "Disponible"}</td>
                  <td>{product.status === "active" ? "Visible" : "Desactivado"}</td>
                  <td className="admin-table-actions">
                    <Link className="ghost-button" to={`/admin/productos/${product.id}`}>
                      Editar
                    </Link>
                    <button className="ghost-button" onClick={() => void toggle(product)}>
                      {product.status === "active" ? "Desactivar" : "Activar"}
                    </button>
                    <button className="ghost-button" onClick={() => void remove(product)}>
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="admin-links">
        <Link className="ghost-button" to="/admin/avanzado">
          Papelera, historial y respaldo
        </Link>
      </div>
      <Link className="back-link" to="/catalogo">
        ← Volver al catálogo
      </Link>
    </section>
  );
}

const emptyProductForm = { name: "", description: "", price: "100", videoUrl: "" };

function ProductFormRoute() {
  const { id } = useParams();
  return <ProductFormPage key={id ?? "nuevo"} productId={id} />;
}

function ProductFormPage({ productId }: { productId?: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const flash = location.state as { notice?: string; error?: string } | null;
  const [selected, setSelected] = useState<ProductDetail | null>(null);
  const [form, setForm] = useState(emptyProductForm);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(flash?.notice ?? "");
  const [error, setError] = useState(flash?.error ?? "");
  const [attributeName, setAttributeName] = useState("");
  const [variantName, setVariantName] = useState("");
  const [variantPrice, setVariantPrice] = useState("");
  const isEditing = Boolean(productId);
  const applyProduct = (product: ProductDetail) => {
    setSelected(product);
    setForm({
      name: product.name,
      description: product.description,
      price: String(product.price),
      videoUrl: product.videoUrl ?? "",
    });
  };
  useEffect(() => {
    if (productId)
      getAdminProduct(productId)
        .then(applyProduct)
        .catch((reason: Error) => setError(reason.message));
  }, [productId]);
  const run = async (message: string, action: () => Promise<void>, fallback: string) => {
    setBusy(message);
    setNotice("");
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : fallback);
    } finally {
      setBusy("");
    }
  };
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const input = {
      name: form.name,
      description: form.description,
      price: Number(form.price),
      videoUrl: form.videoUrl || null,
    };
    if (selected)
      return void run(
        "Guardando cambios...",
        async () => {
          applyProduct(await updateProduct(selected.id, input));
          setNotice("Cambios guardados.");
        },
        "No se pudieron guardar los cambios.",
      );
    void run(
      input.videoUrl ? "Creando producto y capturando imágenes del video..." : "Creando producto...",
      async () => {
        try {
          const { captureWarning, ...created } = await createProduct(input);
          if (captureWarning) window.alert(captureWarning);
          navigate("/admin", {
            replace: true,
            state: {
              notice: `Producto "${created.name}" creado correctamente.${
                created.images.length && created.videoUrl ? ` Se capturaron ${created.images.length} imágenes del video.` : ""
              }`,
            },
          });
        } catch (reason) {
          window.alert(`No se pudo crear el producto: ${reason instanceof Error ? reason.message : "error desconocido."}`);
          throw reason;
        }
      },
      "No se pudo crear el producto.",
    );
  };
  const handleCapture = () =>
    selected &&
    void run(
      "Capturando imágenes del video...",
      async () => {
        applyProduct(await captureVideoImages(selected.id));
        setNotice("Imágenes capturadas.");
      },
      "No se pudieron capturar imágenes del video.",
    );
  const handleImages = (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (selected && files.length)
      void run(
        "Procesando imágenes...",
        async () => applyProduct(await uploadImages(selected.id, files)),
        "No se pudieron subir las imágenes.",
      );
  };
  const refresh = async () => selected && applyProduct(await getAdminProduct(String(selected.id)));
  const attempt = (action: () => Promise<void>, fallback: string) => run("Guardando...", action, fallback);
  const addSize = () => {
    if (!selected || !attributeName.trim()) return;
    void attempt(async () => {
      await createSize(selected.id, attributeName);
      setAttributeName("");
      await refresh();
    }, "No se pudo agregar la talla.");
  };
  const saveInventory = (sizeId: number | null, quantity: number) => {
    if (!selected) return;
    void attempt(
      async () => applyProduct((await updateInventory(selected.id, sizeId, quantity)).product),
      "No se pudo actualizar el inventario.",
    );
  };
  const stockRows = selected
    ? [
        ...(!selected.sizes.length || selected.inventory.some((item) => item.sizeId === null)
          ? [{ sizeId: null, label: "Existencias generales" }]
          : []),
        ...selected.sizes.map((size) => ({ sizeId: size.id, label: `Talla ${size.name}` })),
      ].map((row) => ({ ...row, item: selected.inventory.find((item) => item.sizeId === row.sizeId) }))
    : [];
  const addVariant = () => {
    if (!selected || !variantName.trim()) return;
    void attempt(async () => {
      await createVariant(selected.id, variantName, variantPrice ? Number(variantPrice) : null);
      setVariantName("");
      setVariantPrice("");
      await refresh();
    }, "No se pudo agregar la variante.");
  };
  const makePrimary = (imageId: number) => {
    if (selected)
      void attempt(
        async () => applyProduct(await updateImage(selected.id, imageId, { isPrimary: true })),
        "No se pudo cambiar la imagen principal.",
      );
  };
  const removeImage = (imageId: number) => {
    if (selected && window.confirm("¿Eliminar esta imagen?"))
      void attempt(async () => applyProduct(await deleteImage(selected.id, imageId)), "No se pudo eliminar la imagen.");
  };
  if (isEditing && !selected && !error) return <p className="notice">Cargando producto...</p>;
  return (
    <section className="admin-page admin-dashboard">
      <p className="eyebrow">Panel privado</p>
      <h1>{isEditing ? "Editar producto" : "Nuevo producto"}</h1>
      <fieldset className="form-fieldset" disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
        <form className="create-form" onSubmit={handleSubmit}>
          <label>
            Nombre
            <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>
          <label>
            Descripción
            <textarea
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </label>
          <label>
            Precio MXN
            <input
              required
              min="100"
              step=".01"
              type="number"
              inputMode="decimal"
              value={form.price}
              onChange={(event) => setForm({ ...form, price: event.target.value })}
            />
          </label>
          <label>
            Enlace TikTok o Instagram (opcional)
            <input
              type="url"
              value={form.videoUrl}
              onChange={(event) => setForm({ ...form, videoUrl: event.target.value })}
            />
          </label>
          <button className="button" type="submit">
            {isEditing ? "Guardar cambios" : "Crear producto"}
          </button>
        </form>
        {busy && <p className="notice">{busy}</p>}
        {notice && <p className="notice">{notice}</p>}
        {error && <p className="notice error">{error}</p>}
        {selected && (
          <div className="editor-stack">
            <div className="media-editor">
              <h3>Imágenes ({selected.images.length}/5)</h3>
              <input
                type="file"
                accept="image/png,image/jpeg"
                multiple
                onChange={handleImages}
                disabled={selected.images.length >= 5}
              />
              {selected.videoUrl && (
                <button
                  type="button"
                  className="ghost-button"
                  onClick={handleCapture}
                  disabled={selected.images.length >= 5 || Boolean(busy)}
                >
                  Capturar imágenes del video
                </button>
              )}
              <div className="admin-images">
                {selected.images.map((image) => (
                  <div className="admin-image-item" key={image.id}>
                    <img src={image.url} alt={image.alt} />
                    <button type="button" className="ghost-button" onClick={() => makePrimary(image.id)}>
                      {image.isPrimary ? "Principal" : "Hacer principal"}
                    </button>
                    <button type="button" className="ghost-button" onClick={() => removeImage(image.id)}>
                      Eliminar
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="create-form">
              <h3>Variantes comerciales</h3>
              <div className="inline-form">
                <input
                  value={variantName}
                  onChange={(event) => setVariantName(event.target.value)}
                  placeholder="Nombre de variante"
                />
                <input
                  type="number"
                  inputMode="decimal"
                  min="100"
                  step=".01"
                  value={variantPrice}
                  onChange={(event) => setVariantPrice(event.target.value)}
                  placeholder="Precio opcional"
                />
                <button type="button" className="ghost-button" onClick={addVariant}>
                  Agregar variante
                </button>
              </div>
              <div className="chips">
                {selected.variants.map((variant) => (
                  <span key={variant.id}>
                    {variant.name}
                    {variant.price === null ? "" : ` · $${variant.price.toFixed(2)}`}
                  </span>
                ))}
              </div>
            </div>
            <div className="create-form">
              <h3>Tallas</h3>
              <div className="inline-form">
                <input
                  value={attributeName}
                  onChange={(event) => setAttributeName(event.target.value)}
                  placeholder="Nombre de la talla"
                />
                <button type="button" className="ghost-button" onClick={addSize}>
                  Agregar talla
                </button>
              </div>
              <div className="chips">
                {selected.sizes.map((size) => (
                  <span key={size.id}>{size.name}</span>
                ))}
              </div>
            </div>
            <div className="create-form">
              <h3>Inventario</h3>
              {stockRows.map(({ sizeId, label, item }) => (
                <label className="inventory-row" key={`${sizeId}-${item?.quantity ?? "nuevo"}`}>
                  {label}
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    defaultValue={item?.quantity ?? 0}
                    onBlur={(event) => {
                      const quantity = Number(event.target.value);
                      if (quantity !== (item?.quantity ?? -1)) saveInventory(sizeId, quantity);
                    }}
                  />
                  <span>{!item ? "Sin registrar" : item.isSoldOut ? "Agotado" : "Disponible"}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </fieldset>
      <Link className="back-link" to="/admin">
        ← Volver a productos
      </Link>
    </section>
  );
}

function AdminAdvanced() {
  const [deletedProducts, setDeletedProducts] = useState<
    Array<{ id: number; name: string; deletedAt: string; deleteAfter: string }>
  >([]);
  const [history, setHistory] = useState<
    Array<{ id: number; productId: number | null; action: string; details: string; createdAt: string }>
  >([]);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const load = async () => {
    try {
      const [deleted, entries] = await Promise.all([getDeletedProducts(), getHistory()]);
      setDeletedProducts(deleted);
      setHistory(entries);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar la información.");
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const run = async (message: string, action: () => Promise<string>) => {
    setBusy(message);
    setNotice("");
    setError("");
    try {
      setNotice(await action());
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo completar la acción.");
    } finally {
      setBusy("");
    }
  };
  const restore = (id: number) => {
    if (!window.confirm("¿Restaurar este producto?")) return;
    void run("Restaurando...", async () => {
      await restoreProduct(id);
      return "Producto restaurado.";
    });
  };
  const exportBackup = () =>
    void run("Generando respaldo...", async () => {
      await exportCatalogBackup();
      return "Respaldo generado.";
    });
  const importBackup = (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!window.confirm("Se reemplazará todo el catálogo actual con el contenido del respaldo. ¿Continuar?")) return;
    void run("Restaurando respaldo...", async () => {
      const result = await importCatalogBackup(file);
      await runCleanup();
      return `Respaldo restaurado: ${result.products} productos y ${result.images} imágenes.`;
    });
  };
  return (
    <section className="admin-page admin-dashboard">
      <p className="eyebrow">Panel privado</p>
      <h1>Gestión avanzada</h1>
      <fieldset className="form-fieldset" disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
        {busy && <p className="notice">{busy}</p>}
        {notice && <p className="notice">{notice}</p>}
        {error && <p className="notice error">{error}</p>}
        <section className="admin-advanced">
          <div className="create-form">
            <h3>Respaldo del catálogo</h3>
            <p className="notice">
              Guarda productos e imágenes en un solo archivo .zip para conservarlos o moverlos a otro teléfono.
            </p>
            <button type="button" className="button" onClick={exportBackup}>
              Exportar respaldo
            </button>
            <label>
              Importar respaldo (.zip)
              <input type="file" accept=".zip,application/zip" onChange={importBackup} />
            </label>
          </div>
          <div className="create-form">
            <h3>Recuperación disponible</h3>
            {deletedProducts.length === 0 ? (
              <p className="notice">No hay productos pendientes de recuperación.</p>
            ) : (
              deletedProducts.map((product) => (
                <div className="admin-row" key={product.id}>
                  <span>
                    {product.name}
                    <small> hasta {product.deleteAfter}</small>
                  </span>
                  <button className="ghost-button" onClick={() => restore(product.id)}>
                    Restaurar
                  </button>
                </div>
              ))
            )}
          </div>
          {history.length > 0 && (
            <details className="history-panel" open>
              <summary>Historial reciente</summary>
              {history.map((entry) => (
                <div className="history-row" key={entry.id}>
                  <span>{entry.action}</span>
                  <small>{entry.createdAt}</small>
                </div>
              ))}
            </details>
          )}
        </section>
      </fieldset>
      <Link className="back-link" to="/admin">
        ← Volver al panel
      </Link>
    </section>
  );
}

type Status = { state: "loading" } | { state: "ready" } | { state: "error"; message: string };

export default function App() {
  const [status, setStatus] = useState<Status>({ state: "loading" });
  useEffect(() => {
    getRuntime()
      .then(() => setStatus({ state: "ready" }))
      .catch((reason: unknown) =>
        setStatus({
          state: "error",
          message: reason instanceof Error ? reason.message : "No se pudo abrir la base de datos.",
        }),
      );
  }, []);
  useEffect(() => {
    const handle = CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) void runCleanup().catch((reason: unknown) => console.error(reason));
    });
    return () => void handle.then((entry) => entry.remove());
  }, []);
  return (
    <Layout>
      {status.state === "loading" && <p className="notice">Preparando catálogo...</p>}
      {status.state === "error" && <p className="notice error">{status.message}</p>}
      {status.state === "ready" && (
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/catalogo" element={<Catalog />} />
          <Route path="/producto/:id" element={<ProductDetailPage />} />
          <Route path="/admin" element={<AdminProducts />} />
          <Route path="/admin/productos/nuevo" element={<ProductFormRoute />} />
          <Route path="/admin/productos/:id" element={<ProductFormRoute />} />
          <Route path="/admin/avanzado" element={<AdminAdvanced />} />
        </Routes>
      )}
    </Layout>
  );
}
