# Uso: jq -n -f .github/scripts/check-manifest-sources.jq package.json
# npm también interpreta nombres de tarball y rutas sin protocolo como archivos.
def registry_spec:
  type == "string" and test("\\A[A-Za-z0-9 ^~<>=*|._+-]*\\z")
  and (gsub("^ +| +$"; "") | (startswith(".") or test("\\.(tgz|tar|tar\\.gz)\\z"; "i")) | not);

def package_name:
  "(?:@[A-Za-z0-9~-][A-Za-z0-9._~-]*/)?[A-Za-z0-9~-][A-Za-z0-9._~-]*";

# npm puede tomar el selector como valor si falta la clave ".".
def valid_selector:
  . == "." or (test("\\A" + package_name + "(@.*)?\\z")
    and (sub("\\A" + package_name + "@?"; "") | registry_spec));

def invalid_entries($path; $override):
  if type != "object" then $path
  else
    to_entries[] | ($path + [.key]) as $next
    | if $override and (.key | valid_selector | not) then $path
      elif $override and .key != "." and (.value | type == "object") then
        .value | invalid_entries($next; true)
      elif (.value | registry_spec) then empty
      elif $override and (.value | type == "string" and test("\\A\\$" + package_name + "\\z")) then empty
      else $next end
  end;

[inputs]
| if length != 1 or (.[0] | type != "object") then
    "package.json debe contener un único objeto JSON.\n" | halt_error(1)
  else
    .[0]
    | [("dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "overrides") as $field
       | select(has($field)) | .[$field] | invalid_entries([$field]; $field == "overrides")]
    | if length == 0 then empty
      else "Especificaciones no permitidas en package.json:\n"
        + (map("  " + tojson) | join("\n")) + "\n" | halt_error(1)
      end
  end
