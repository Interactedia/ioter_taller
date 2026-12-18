# Incidente U08: migracion modificada despues de su aplicacion

Estado: ABIERTO — bloqueo de despliegue productivo. No afecta instalaciones nuevas.

## Evidencia observada (modo lectura, 2026-12-17)

- `ioter_taller` y `ioter_taller_qa` registran en `_prisma_migrations` checksum
  `615b97dfadfad13ff4a581c9800bb397f5a12f8f2fd2a80a20534b533641cad3` para
  `20261217090000_u08_documents`.
- El archivo en el repositorio antes de la correccion tenia checksum
  `01f4f5e49f12912238a204ec6197b810fc4f927d7c5c165539e179a4eb958d89` y era
  INVALIDO para base vacia: declaraba `"DocumentClassification"`/`"DocumentStatus"`
  pero referenciaba `"document_classification"`/`"document_status"`.
- El esquema real en `ioter_taller` usa los tipos `"DocumentClassification"` y
  `"DocumentStatus"` (PascalCase), consistentes con `schema.prisma` (enums sin @map).
- Fuentes razonables revisadas sin encontrar el archivo original aplicado:
  respaldos existentes (pre-u04..pre-u08, anteriores a U08), archivos temporales
  conservados (2 variantes), sin historial Git. No se intento fuerza bruta del checksum.

## Correccion aplicada (Prioridad B)

`prisma/migrations/20261217090000_u08_documents/migration.sql` ahora referencia
exactamente los nombres requeridos por `schema.prisma`
(`"DocumentClassification"`, `"DocumentStatus"`). Verificado: instala limpio desde
base vacia y produce el mismo esquema que la base productiva (19 tablas, tipos,
constraints, indice y secuencia de folios equivalentes).

## Estado del checksum historico

El checksum del archivo corregido NO coincide con el registrado en las bases ya
migradas (drift historico preexistente). NO se reparo el checksum y no se toco
`_prisma_migrations` ni se uso `prisma migrate resolve`.

## Procedimiento futuro de reconciliacion (requiere autorizacion)

Opciones para el despliegue autorizado sobre `ioter_taller`:
1. Preferente: recuperar el archivo exacto aplicado (checksum 615b97df...) desde
   el entorno/historial donde se genero U08 y restaurarlo como contenido de la
   migracion; entonces `prisma migrate deploy` vuelve a cuadrar sin tocar la base.
2. Alternativa: con autorizacion explicita, reconciliar el registro historico
   (`prisma migrate resolve`) SOLO tras verificar con `prisma migrate diff` que
   el esquema real coincide con el historial corregido; documentar la operacion.
Mientras exista el drift, `prisma migrate deploy` contra `ioter_taller` fallara:
es un bloqueo de despliegue, no de instalacion.
