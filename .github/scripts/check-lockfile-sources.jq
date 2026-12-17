# Vincula cada paquete de package-lock.json con la versión publicada que declara.
# npm audit --package-lock-only evalúa el nombre y la versión escritos en el bloqueo, mientras que
# npm ci instala en la ruta de la clave el tarball de `resolved` y solo comprueba su `integrity`.
# Exigir la URL del registro público para ese nombre y esa versión, con un hash sha512, hace que
# lo auditado sea lo instalado.
#
# Uso: jq -n -f .github/scripts/check-lockfile-sources.jq package-lock.json
# Sin salida y código 0 si el bloqueo es válido. Código 1 con la causa en stderr si no lo es.
#
# El nombre sale de la ruta. Se rechazan las entradas con `name` (alias), `link` (enlaces y
# workspaces) o `hasShrinkwrap`, y cualquier origen distinto del registro público, como git u
# otros registros. Adoptar alguno exige ajustar esta regla.
# Una dependencia empaquetada anidada (`inBundle`) se acepta solo sin `resolved` ni `integrity`:
# npm la toma del tarball verificado del paquete que la incluye o, si falta en él, la descarga del
# registro por nombre y versión. Eso exige que no haya yarn.lock, con el que npm completaría su origen,
# y lo comprueba check-lockfile-sources.sh. La versión que realmente empaqueta el padre no se comprueba.

# Formatos de nombre y versión de npm sin `/` sobrante ni segmentos `.` o `..`, para que la URL
# construida no pueda normalizarse hacia otro tarball. \A y \z anclan sin admitir saltos de línea.
def name_pattern:
  "(?:@[A-Za-z0-9~-][A-Za-z0-9._~-]*/)?[A-Za-z0-9~-][A-Za-z0-9._~-]*";

def key_pattern:
  "\\A(?:node_modules/" + name_pattern + "/)*node_modules/(?<name>" + name_pattern + ")\\z";

def valid_version:
  type == "string"
  and test("\\A(?:0|[1-9][0-9]*)\\.(?:0|[1-9][0-9]*)\\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?\\z");

def valid_integrity:
  type == "string" and test("\\Asha512-[A-Za-z0-9+/]{86}==\\z");

def registry_tarball($name; $version):
  "https://registry.npmjs.org/" + $name + "/-/" + ($name | sub("\\A@[^/]+/"; "")) + "-" + $version + ".tgz";

# Entrada {key, value} del bloqueo. Cada condición solo se evalúa si las anteriores se cumplen.
def valid_entry:
  .key as $key
  | .value as $entry
  | ($key | test(key_pattern))
    and ($entry | type) == "object"
    and (($entry | has("name") or has("link") or has("hasShrinkwrap")) | not)
    and ($entry.version | valid_version)
    and (
      ($key | capture(key_pattern).name) as $name
      | if $entry.inBundle == true and ($key | test("/node_modules/")) then
          ($entry | has("resolved") or has("integrity")) | not
        else
          $entry.resolved == registry_tarball($name; $entry.version)
          and ($entry.integrity | valid_integrity)
        end
    );

def check_lockfile:
  if type != "object" or .lockfileVersion != 3 or (.packages | type) != "object" then
    "El bloqueo debe ser un objeto con lockfileVersion 3 y la sección packages.\n" | halt_error(1)
  else
    [ .packages | to_entries[] | select(.key != "") | select(valid_entry | not) | .key ]
    | if length == 0 then empty
      else
        "Entradas del bloqueo sin origen verificable en el registro público de npm:\n"
        + (map("  " + tojson) | join("\n")) + "\n"
        | halt_error(1)
      end
  end;

# Con -n se leen todas las entradas: un archivo vacío o con varios documentos JSON no se da por válido.
[inputs]
| if length != 1 then
    "El bloqueo debe contener exactamente un documento JSON. Ejecuta la regla con jq -n.\n" | halt_error(1)
  else
    .[0] | check_lockfile
  end
