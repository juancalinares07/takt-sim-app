# TAKT SIM — Simulador de Takt Plan

Herramienta web colaborativa para simular y visualizar Takt Plans en 2D. Permite a equipos de construccion crear proyectos independientes, dibujar zonas sobre planos, cargar datos de Excel y correr simulaciones visuales paso a paso.

## Funcionalidades

- Autenticacion de usuarios: Login/registro con email y password
- Gestion de proyectos: Crear, guardar, duplicar y eliminar proyectos independientes
- Editor visual de zonas: Dibuja poligonos sobre planos PDF o imagenes
- Carga de datos Excel: Importa datos de Takt Plan en formato tabular
- Simulacion animada: Reproduce el avance takt por takt con colores por actividad
- Conversor de Excel: Transforma Takt Plans existentes (formato matricial o tabular) al formato que necesita la app
- Auto-guardado: Los cambios se guardan automaticamente en la nube
- Exportar/Importar: Exporta proyectos como JSON para compartir

## Setup Rapido

### 1. Crear proyecto en Supabase (gratis)

1. Ve a https://supabase.com y crea una cuenta
2. Crea un nuevo proyecto
3. Ve a SQL Editor y ejecuta el contenido de supabase-schema.sql
4. Ve a Settings > API y copia tu Project URL y anon public key

### 2. Configurar variables de entorno

```bash
cp .env.local.example .env.local
```

Edita .env.local con tus credenciales de Supabase.

### 3. Instalar y correr

```bash
npm install
npm run dev
```

Abre http://localhost:3000

## Deploy en Vercel

1. Sube el proyecto a GitHub:

```bash
git init
git add .
git commit -m "Initial commit - Takt Sim app"
git remote add origin https://github.com/tu-usuario/takt-sim-app.git
git push -u origin main
```

2. Ve a https://vercel.com, importa el repositorio
3. En Environment Variables, agrega NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY
4. Click Deploy

## Formato de Datos Excel

La app acepta dos formatos:

Formato Tabular (directo): una fila por cada combinacion actividad-zona-takt, con columnas Takt, Zona, Actividad, Color.

Formato Matricial (convertible): zonas como filas y periodos como columnas. El Conversor integrado transforma este formato al tabular automaticamente.

## Tech Stack

- Next.js 15 (Framework React)
- Supabase (Auth + Base de datos PostgreSQL)
- Tailwind CSS
- SheetJS (Parsing de Excel)
- PDF.js (Rendering de PDFs)
- Canvas API (Dibujo y simulacion 2D)
