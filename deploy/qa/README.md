# IOTER Taller · Prueba de Yoab y Fabiola

Una computadora Ubuntu o Debian. Usar una sesión Linux de pruebas, sin sudo, y cuentas IOTER individuales con rol ADMIN. Funciona únicamente en el equipo anfitrión, en Chrome o Chromium con cookies seguras sobre localhost. No se configura acceso desde otra computadora, red ni Internet. No usar información real.

## Preparar el equipo

Se requieren Git, Bash, curl, flock, Node.js 24 con npm, binarios de PostgreSQL 16, servidor MinIO y su cliente oficial mc en PATH. El instalador no instala esos paquetes del sistema. Verificar que mc sea el cliente MinIO y no Midnight Commander. Usar binarios de confianza. La compilación requiere Internet para npm y las fuentes. Reservar los puertos locales 3200, 3311, 55432, 9010 y 9011. Si PostgreSQL 16 está fuera de la ruta de Debian, definir PG16_BIN con el directorio que contiene initdb, postgres y pg_ctl.

Desde una terminal del equipo con acceso al repositorio privado:

```bash
git clone --branch chore/qa-office https://github.com/Interactedia/ioter_taller.git ioter-prueba
cd ioter-prueba
bash deploy/qa/office.sh check
bash deploy/qa/office.sh install
```

Solo continuar si cada paso termina correctamente. La instalación prepara servicios de prueba separados, aplica migraciones sin reset, comprueba lectura y escritura de objetos y verifica la API. El primer comando de verificación solo comprueba herramientas. No reutilizar una instalación con datos anteriores.

## Crear las dos cuentas una sola vez

Los correos siguientes son identificadores locales ficticios. Cada persona elige una contraseña distinta en la terminal, de preferencia de 16 caracteres o más. No compartir contraseñas en el chat.

```bash
bash deploy/qa/office.sh admin yoab@example.invalid Yoab
bash deploy/qa/office.sh admin fabiola@example.invalid Fabiola
bash deploy/qa/office.sh start
```

Abrir [IOTER local](http://localhost:3200) únicamente después del mensaje de inicio. Usar localhost, no la dirección IP. Mantener abierta la terminal. Al terminar pulsar Ctrl+C y esperar a que PostgreSQL se detenga. En días posteriores basta con entrar al directorio ioter-prueba y repetir start.

## Sesión compartida

1. Yoab abre el banco de prueba por 100,000 MXN y prepara cliente, categoría, plantilla, trabajador y tarifa. Cierra su sesión.
2. Fabiola inicia sesión y confirma que puede abrir Nómina. Crea el proyecto, captura anticipo, materiales, horas, nómina y gasto general siguiendo la [guía del ciclo financiero](../../docs/fin01/UI-FIN02-04.md). Adjunta un comprobante sintético y comprueba que puede descargarlo. Entrega, cobra el saldo y cierra el proyecto.
3. Yoab revisa resultados e IVA. Deben quedar 73,000 de resultado operativo y 173,000 en banco tras el pago simulado. No duplicar las capturas ni la apertura al cambiar de usuario. Ambos ADMIN pueden ver nómina y modificar configuración.
4. Detener, volver a iniciar y verificar que el proyecto cerrado y el comprobante siguen disponibles.

## Datos y diagnóstico

El directorio privado es $XDG_DATA_HOME/ioter-qa o, por defecto, ~/.local/share/ioter-qa. Contiene secret, pg, objects y registros postgres.log, minio.log, api.log y web.log. Para conservar la prueba copiar el directorio completo a almacenamiento protegido con los procesos detenidos. No borrar secret, no subirlo al repositorio y no utilizar la base para pruebas automáticas que requieran empezar en vacío.

La validación en entorno de desarrollo usó PostgreSQL 16 y un emulador S3 con compilaciones ya preparadas. Falta validar la provisión con los binarios MinIO y mc del equipo de oficina. No es un despliegue productivo.
