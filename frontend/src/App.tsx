import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import type { ProductDetail, ProductSummary } from "@wabis/shared";
import {
  captureVideoImages,
  createProduct,
  createVariant,
  createSize,
  getAdminProduct,
  getAdminProducts,
  getDeletedProducts,
  getHistory,
  getProduct,
  getProducts,
  getCsrfToken,
  getSession,
  login,
  setProductStatus,
  updateInventory,
  updateImage,
  updateProduct,
  uploadImages,
  restoreProduct,
} from "./api";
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

const ADVANCED_MANAGEMENT_ENABLED = false;

const AuthContext = createContext<{
  authenticated: boolean;
  ready: boolean;
  setAuthenticated: (value: boolean) => void;
}>({
  authenticated: false,
  ready: false,
  setAuthenticated: () => undefined,
});

function Layout({ children }: { children: React.ReactNode }) {
  const { authenticated } = useContext(AuthContext);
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
          {ADVANCED_MANAGEMENT_ENABLED && authenticated && (
            <NavLink to="/admin/avanzado" className={({ isActive }) => (isActive ? "active" : undefined)}>
              Gestión avanzada
            </NavLink>
          )}
          <ThemeToggle />
        </nav>
      </header>
      <main>{children}</main>
      <footer>© {new Date().getFullYear()} Wabis. Todos los derechos reservados.</footer>
    </div>
  );
}

function getVideoEmbedUrl(videoUrl: string, loop = true): string | null {
  try {
    const url = new URL(videoUrl);
    const tiktokMatch = url.pathname.match(/\/video\/(\d+)/);
    if (url.hostname.endsWith("tiktok.com") && tiktokMatch?.[1]) {
      return `https://www.tiktok.com/player/v1/${tiktokMatch[1]}?autoplay=1&loop=${loop ? 1 : 0}&controls=1&music_info=1&description=1`;
    }
    if (url.hostname.endsWith("instagram.com")) {
      const instagramMatch = url.pathname.match(/\/(?:reel|p)\/([^/]+)/);
      if (instagramMatch?.[1])
        return `https://www.instagram.com/${url.pathname.split("/")[1]}/${instagramMatch[1]}/embed`;
    }
  } catch {
    return null;
  }
  return null;
}

const DEFAULT_VIDEO_VOLUME = 20;

function useTikTokPlayer(iframeRef: React.RefObject<HTMLIFrameElement | null>, onEnded?: () => void) {
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  useEffect(() => {
    const send = (type: string, value?: number) =>
      iframeRef.current?.contentWindow?.postMessage({ type, value, "x-tiktok-player": true }, "*");
    const unmute = () => {
      send("setVolume", DEFAULT_VIDEO_VOLUME);
      send("unMute");
    };
    let started = false;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow || !event.data?.["x-tiktok-player"]) return;
      const { type, value } = event.data as { type: string; value?: number };
      if (type === "onPlayerReady") {
        started = false;
        send("setVolume", DEFAULT_VIDEO_VOLUME);
      }
      if (type === "onStateChange" && value === 1 && !started) {
        started = true;
        if (navigator.userActivation?.hasBeenActive ?? true) unmute();
        else {
          window.addEventListener("pointerdown", unmute, { once: true });
          window.addEventListener("keydown", unmute, { once: true });
        }
      }
      if (type === "onStateChange" && value === 0) onEndedRef.current?.();
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pointerdown", unmute);
      window.removeEventListener("keydown", unmute);
    };
  }, [iframeRef]);
}

function ProductMedia({
  product,
  playing,
  onToggle,
  onEnded,
}: {
  product: ProductSummary;
  playing: boolean;
  onToggle: () => void;
  onEnded: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const embedUrl = product.videoUrl ? getVideoEmbedUrl(product.videoUrl, false) : null;
  const image = product.images[0];
  useTikTokPlayer(iframeRef, onEnded);

  const toggleVideo = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onToggle();
  };

  return (
    <div className="product-image">
      {playing && embedUrl ? (
        <iframe
          ref={iframeRef}
          className="product-video"
          src={embedUrl}
          title={`Video de ${product.name}`}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : image ? (
        <img src={image.url} alt={image.alt || product.name} />
      ) : (
        <span>Wabis</span>
      )}
      {embedUrl && (
        <button
          className={`video-toggle ${playing ? "is-playing" : ""}`}
          type="button"
          onClick={toggleVideo}
          aria-label={playing ? "Pausar video" : "Reproducir video"}
        >
          {playing ? "Ⅱ" : "▶"}
        </button>
      )}
    </div>
  );
}

function ProductCard({
  product,
  playing,
  onToggle,
  onEnded,
}: {
  product: ProductSummary;
  playing: boolean;
  onToggle: () => void;
  onEnded: () => void;
}) {
  return (
    <Link className="product-card" to={`/producto/${product.id}`}>
      <ProductMedia product={product} playing={playing} onToggle={onToggle} onEnded={onEnded} />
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

const hasVideo = (product: ProductSummary) => Boolean(product.videoUrl && getVideoEmbedUrl(product.videoUrl));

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
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    setLoading(true);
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
        setPlayingId(data.items.find(hasVideo)?.id ?? null);
      })
      .catch((reason: Error) => !ignore && setError(reason.message))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, [search, sort, page]);
  const playNext = (id: number) =>
    setPlayingId(products.slice(products.findIndex((item) => item.id === id) + 1).find(hasVideo)?.id ?? null);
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
          <ProductCard
            key={product.id}
            product={product}
            playing={playingId === product.id}
            onToggle={() => setPlayingId((current) => (current === product.id ? null : product.id))}
            onEnded={() => playNext(product.id)}
          />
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

function ProductDetailPage() {
  const { id } = useParams();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const videoRef = useRef<HTMLIFrameElement>(null);
  useTikTokPlayer(videoRef);
  useEffect(() => {
    if (id)
      getProduct(id)
        .then(setProduct)
        .catch(() => setProduct(null));
  }, [id]);
  if (!product) return <p className="notice">Cargando producto...</p>;
  return (
    <section className="detail-page">
      <Link className="back-link" to="/catalogo">
        ← Volver al catálogo
      </Link>
      <div className="detail-grid">
        <div className="detail-gallery">
          {product.videoUrl && getVideoEmbedUrl(product.videoUrl) && (
            <div className="detail-video">
              <iframe
                ref={videoRef}
                src={getVideoEmbedUrl(product.videoUrl) ?? undefined}
                title={`Video de ${product.name}`}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
          {product.images.length ? (
            product.images.map((image) => <img key={image.id} src={image.url} alt={image.alt || product.name} />)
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
          {product.videoUrl && (
            <a className="button" href={product.videoUrl} target="_blank" rel="noreferrer">
              Ver video del producto ↗
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

function useAdminCsrf(): string {
  const [csrf, setCsrf] = useState("");
  useEffect(() => {
    void getCsrfToken().then(setCsrf);
  }, []);
  return csrf;
}

function AdminLogin() {
  const { setAuthenticated } = useContext(AuthContext);
  const [username, setUsername] = useState("Admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await login(username, password);
      setPassword("");
      setAuthenticated(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo iniciar sesión.");
    }
  };
  return (
    <section className="admin-page">
      <p className="eyebrow">Panel privado</p>
      <h1>Administración Wabis</h1>
      <form className="login-form" onSubmit={handleLogin}>
        <label>
          Usuario
          <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <p className="notice error">{error}</p>}
        <button className="button" type="submit">
          Iniciar sesión
        </button>
      </form>
      <Link className="back-link" to="/catalogo">
        ← Volver al catálogo
      </Link>
    </section>
  );
}

function AdminGate({ children }: { children: React.ReactNode }) {
  const { authenticated, ready } = useContext(AuthContext);
  if (!ready) return <p className="notice">Cargando...</p>;
  return authenticated ? children : <AdminLogin />;
}

function AdminProducts() {
  const flash = useLocation().state as { notice?: string } | null;
  const { setAuthenticated } = useContext(AuthContext);
  const csrf = useAdminCsrf();
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const load = () =>
    getAdminProducts()
      .then((result) => setProducts(result.items))
      .catch(() => setAuthenticated(false))
      .finally(() => setLoading(false));
  useEffect(() => {
    void load();
  }, []);
  const toggle = async (product: ProductSummary) => {
    if (product.status === "active" && !window.confirm(`¿Desactivar ${product.name}?`)) return;
    await setProductStatus(product.id, product.status === "active" ? "inactive" : "active", undefined, csrf);
    await load();
  };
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
  const csrf = useAdminCsrf();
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
          applyProduct(await updateProduct(selected.id, input, csrf));
          setNotice("Cambios guardados.");
        },
        "No se pudieron guardar los cambios.",
      );
    void run(
      input.videoUrl ? "Creando producto y capturando imágenes del video..." : "Creando producto...",
      async () => {
        try {
          const { captureWarning, ...created } = await createProduct(input, csrf);
          if (captureWarning) window.alert(captureWarning);
          navigate("/admin", {
            replace: true,
            state: {
              notice: `Producto "${created.name}" creado correctamente.${
                created.images.length ? ` Se capturaron ${created.images.length} imágenes del video.` : ""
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
        applyProduct(await captureVideoImages(selected.id, csrf));
        setNotice("Imágenes capturadas.");
      },
      "No se pudieron capturar imágenes del video.",
    );
  const handleImages = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (selected && files)
      void run(
        "Subiendo imágenes...",
        async () => applyProduct(await uploadImages(selected.id, files, csrf)),
        "No se pudieron subir las imágenes.",
      );
  };
  const refresh = async () => selected && applyProduct(await getAdminProduct(String(selected.id)));
  const addSize = async () => {
    if (!selected || !attributeName.trim()) return;
    await createSize(selected.id, attributeName, csrf);
    setAttributeName("");
    await refresh();
  };
  const saveInventory = async (sizeId: number | null, quantity: number) => {
    if (!selected) return;
    applyProduct((await updateInventory(selected.id, sizeId, quantity, csrf)).product);
  };
  const stockRows = selected
    ? [
        ...(!selected.sizes.length || selected.inventory.some((item) => item.sizeId === null)
          ? [{ sizeId: null, label: "Existencias generales" }]
          : []),
        ...selected.sizes.map((size) => ({ sizeId: size.id, label: `Talla ${size.name}` })),
      ].map((row) => ({ ...row, item: selected.inventory.find((item) => item.sizeId === row.sizeId) }))
    : [];
  const addVariant = async () => {
    if (!selected || !variantName.trim()) return;
    await createVariant(selected.id, variantName, variantPrice ? Number(variantPrice) : null, csrf);
    setVariantName("");
    setVariantPrice("");
    await refresh();
  };
  const makePrimary = async (imageId: number) => {
    if (selected) applyProduct(await updateImage(selected.id, imageId, { isPrimary: true }, csrf));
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
              <h3>Imágenes</h3>
              <input type="file" accept="image/png,image/jpeg" multiple onChange={handleImages} />
              {selected.videoUrl && (
                <button type="button" className="ghost-button" onClick={handleCapture}>
                  Capturar imágenes del video
                </button>
              )}
              <div className="admin-images">
                {selected.images.map((image) => (
                  <div className="admin-image-item" key={image.id}>
                    <img src={image.url} alt={image.alt} />
                    <button type="button" className="ghost-button" onClick={() => void makePrimary(image.id)}>
                      {image.isPrimary ? "Principal" : "Hacer principal"}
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
                  min="100"
                  step=".01"
                  value={variantPrice}
                  onChange={(event) => setVariantPrice(event.target.value)}
                  placeholder="Precio opcional"
                />
                <button type="button" className="ghost-button" onClick={() => void addVariant()}>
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
                <button type="button" className="ghost-button" onClick={() => void addSize()}>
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
                    min="0"
                    defaultValue={item?.quantity ?? 0}
                    onBlur={(event) => {
                      const quantity = Number(event.target.value);
                      if (quantity !== (item?.quantity ?? -1)) void saveInventory(sizeId, quantity);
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
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [csrf, setCsrf] = useState("");
  const [deletedProducts, setDeletedProducts] = useState<
    Array<{ id: number; name: string; deletedAt: string; deleteAfter: string }>
  >([]);
  const [history, setHistory] = useState<
    Array<{ id: number; productId: number | null; action: string; details: string; createdAt: string }>
  >([]);
  const load = async () => {
    try {
      const [deleted, historyEntries, token] = await Promise.all([getDeletedProducts(), getHistory(), getCsrfToken()]);
      setDeletedProducts(deleted);
      setHistory(historyEntries);
      setCsrf(token);
      setAuthorized(true);
    } catch {
      setAuthorized(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const restore = async (id: number) => {
    if (!window.confirm("¿Restaurar este producto?")) return;
    await restoreProduct(id, csrf);
    await load();
  };
  if (authorized === null) return <p className="notice">Cargando gestión avanzada...</p>;
  if (!authorized)
    return (
      <section className="admin-page">
        <p className="eyebrow">Acceso restringido</p>
        <h1>Gestión avanzada</h1>
        <p className="notice error">Debes iniciar sesión como administrador para ver esta sección.</p>
        <Link className="back-link" to="/admin">
          Ir a iniciar sesión →
        </Link>
      </section>
    );
  return (
    <section className="admin-page admin-dashboard">
      <p className="eyebrow">Panel privado</p>
      <h1>Gestión avanzada</h1>
      <section className="admin-advanced">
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
                <button className="ghost-button" onClick={() => void restore(product.id)}>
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
      <Link className="back-link" to="/admin">
        ← Volver al panel
      </Link>
    </section>
  );
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void getSession().then((session) => {
      setAuthenticated(session.authenticated);
      setReady(true);
    });
  }, []);
  return (
    <AuthContext.Provider value={{ authenticated, ready, setAuthenticated }}>
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/catalogo" element={<Catalog />} />
          <Route path="/producto/:id" element={<ProductDetailPage />} />
          <Route
            path="/admin"
            element={
              <AdminGate>
                <AdminProducts />
              </AdminGate>
            }
          />
          <Route
            path="/admin/productos/nuevo"
            element={
              <AdminGate>
                <ProductFormRoute />
              </AdminGate>
            }
          />
          <Route
            path="/admin/productos/:id"
            element={
              <AdminGate>
                <ProductFormRoute />
              </AdminGate>
            }
          />
          {ADVANCED_MANAGEMENT_ENABLED && <Route path="/admin/avanzado" element={<AdminAdvanced />} />}
        </Routes>
      </Layout>
    </AuthContext.Provider>
  );
}
