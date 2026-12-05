# Lumen — Asistente de IA (J.A.R.V.I.S.)

Asistente inteligente por voz en español con **"Hey Jarvis"** siempre activo, visión de pantalla y cámara en tiempo real, búsqueda en internet y chat.

---

## ¿Qué tienes que descargar? (Todo es gratis)

Antes de empezar, necesitas tener estas cosas:

1. **Node.js (versión LTS):** Descárgalo aquí → **[https://nodejs.org](https://nodejs.org/)** *(haz clic en el botón verde **LTS** e instálalo dando Siguiente a todo).*
2. **Navegador compatible:** **Google Chrome** ([descargar](https://www.google.com/chrome/)) o **Microsoft Edge** *(necesario para usar "Hey Jarvis", compartir pantalla y cámara).*
3. **Los archivos de esta IA:** Se descargan desde esta misma página de GitHub *(ver Paso 1 abajo).*
4. **Una clave gratuita de Google Gemini:** Se saca en 1 minuto en **[https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)** con tu cuenta de Google *(no hay que descargar nada para esto).*

---

## ¿Dónde meterse para descargar e instalar la IA?

### Paso 1: Descargar la carpeta desde esta página de GitHub
1. Sube hasta arriba de esta página.
2. Haz clic en el botón verde **`<> Código`** *(si te sale en inglés dice **`<> Code`**)* que está arriba a la derecha.
3. En el menú que se abre, haz clic abajo donde dice **`Descargar ZIP`** *(o **`Download ZIP`**)*.
4. Ve a tu carpeta de **Descargas** en tu PC.
5. Haz **clic derecho** sobre el archivo `.zip` que descargaste y elige **`Extraer todo...`** → **`Extraer`**.
   - Se creará una carpeta normal (puedes moverla a tu **Escritorio** o **Documentos**).

### Paso 2: Crear tu clave gratis y guardarla en la carpeta
1. Entra a **[https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)** e inicia sesión con tu cuenta de Google.
2. Haz clic en **`Crear clave de API`** *(o **`Create API key`**)* y **cópiala**.
3. Abre el **Bloc de notas** de Windows.
4. Escribe esta línea (borrando `PEGA_TU_CLAVE_AQUI` y pegando la clave que copiaste):
   ```text
   GEMINI_API_KEY=PEGA_TU_CLAVE_AQUI
   ```
5. Haz clic en **`Archivo → Guardar como...`**:
   - Entra **dentro de la carpeta** que extrajiste en el Paso 1 *(donde ves archivos como `server.ts`, `package.json` y `index.html`)*.
   - Donde dice **`Tipo`**, cámbialo a **`Todos los archivos (*.*)`**.
   - Donde dice **`Nombre`**, escribe exactamente: **`.env`**
   - Haz clic en **`Guardar`**.

### Paso 3: Instalar la IA (solo se hace la primera vez)
1. Abre la carpeta del proyecto *(donde están `package.json` y `server.ts`)*.
2. Haz clic arriba en la **barra de dirección** de la carpeta *(donde sale la ruta, por ejemplo `C:\Users\...\Escritorio\...`)*.
3. Borra eso, escribe **`cmd`** y presiona **Enter** *(se abrirá una ventana negra)*.
4. Escribe lo siguiente y presiona **Enter**:
   ```text
   npm install
   ```
5. Espera 1 o 2 minutos hasta que termine de descargar todo y vuelva a dejarte escribir.

### Paso 4: Encender a Jarvis
1. En esa misma ventana negra, escribe esto y presiona **Enter**:
   ```text
   npm run dev
   ```
2. **No cierres la ventana negra** mientras estés usando la IA *(puedes minimizarla)*.

### Paso 5: Abrir e instalar la app en tu PC
1. Abre **Google Chrome** o **Microsoft Edge**.
2. Arriba, donde se escriben las páginas web, entra a:
   **`http://localhost:3000`**
3. Haz clic una vez en la pantalla y dale **`Permitir`** al micrófono para activar **"Hey Jarvis"**.
4. *(Opcional)* Si quieres dejarla como una aplicación con ícono en tu escritorio, haz clic en el botón **`Instalar`** arriba a la derecha.

---

## ¿Cómo volver a abrirla otros días?

Ya no tienes que repetir la descarga ni `npm install`. Solo haz esto:
1. Abre la carpeta del proyecto.
2. Haz clic en la barra de arriba, escribe **`cmd`** y pulsa **Enter**.
3. Escribe **`npm run dev`** y pulsa **Enter**.
4. Abre la app instalada *(o entra en Chrome/Edge a **`http://localhost:3000`**)*.

---

## Preguntas rápidas
- **¿Cómo hago que vea mi pantalla o abra la cámara?** Solo dile *"Hey Jarvis, ¿puedes ver mi pantalla?"* o *"Hey Jarvis, abre la cámara"* (o usa los botones de pantalla y cámara junto al botón **Hey Jarvis**) y acepta el permiso del navegador.
- **¿Se puede usar mientras hago otras cosas?** Sí, **minimiza** la ventana (no la cierres con la X) para que siga escuchando **"Hey Jarvis"**.
- **¿Debo compartir mi archivo `.env`?** **No**, tu clave `GEMINI_API_KEY` es personal.
