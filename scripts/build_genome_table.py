#!/usr/bin/env python3
"""
Build a MARTi genome reference table for the genome spread measure.

The table lists every reference sequence (contig) the engine may see in BLAST hits, with the
genome it belongs to and its length. The engine uses it to place reads on whole genomes and to
work out how evenly a taxon's reads are spread across its genome.

Output format (tab-separated):

    #MARTiGenomeTable  version=4  taxidGrouping=yes|no  sortedBy=normalisedAccession  groups=<file>  source=<description>
    #accession  group_id  taxid  length  molecule  kind  name
    NC_000913.3  GCF_000005845.2  511145  4641652  NC_000913.3  chromosome     -
    U00096.3     GCF_000005845.2  511145  4641652  NC_000913.3  chromosome     -
    NC_000001.11 GCF_000001405.40 9606    248956422 NC_000001.11 chromosome    1
    NC_012920.1  GCF_000001405.40 9606    16569    NC_012920.1  mitochondrion  MT

molecule names the sequence an accession stands for. It differs from accession only when one
molecule is listed under two accessions (GenBank and RefSeq), so the engine counts its length once.
group_id is "-" when the genome a contig belongs to is unknown (for example nt). taxidGrouping
tells the engine whether contigs with no group_id may be grouped by strain-level taxid. It must be
"no" for nt / core_nt, where one strain taxid can cover a complete chromosome as well as separate
gene entries for the same strain.

kind is "mitochondrion" or "plastid" for organelle sequences, "chromosome" or "plasmid" where that
is known, and "-" otherwise. The engine keeps organelles apart from the nuclear genome of the same
assembly, because organelles are present in many copies per cell and would make the nuclear genome's
reads look clustered. Chromosome and plasmid only change how the GUI describes a genome.

name is the sequence's short name, such as "1", "X" or "pO157", used to label it in the GUI's
coverage strip ("-" if unknown). It comes from the assembly report's Sequence-Name, or from a title
such as "... chromosome II, complete sequence".

Three ways to build a table:

1. From a BLAST database (nt, core_nt or any other), using blastdbcmd. No genome grouping is
   known, so each sequence is a genome on its own. Sequences of at least 100 kb are kept, plus
   shorter ones whose title says they are a complete genome (viruses, mitochondria, plastids),
   down to 1 kb:

       build_genome_table.py --blastdb /path/to/core_nt --output core_nt.genometable

2. From NCBI assembly files (RefSeq / GenBank genome databases). Needs assembly_summary.txt and
   the *_assembly_report.txt files of the assemblies in the database:

       build_genome_table.py --assembly-summary assembly_summary.txt \\
           --assembly-reports reports_dir --output refseq.genometable

3. From the FASTA files used to build the database, one genome per file:

       build_genome_table.py --fasta genomes/*.fna.gz --output mydb.genometable

Rows are sorted by accession with any database prefix and version removed ("NC_000913.3" ->
"NC_000913"), the form the engine looks accessions up by. That lets the engine read a very large table
on demand, with a binary search, rather than loading it all into memory.

A companion file, <output>.groups, lists the contigs of every genome made of more than one sequence,
sorted by genome, so the engine can find a whole genome without scanning the table:

    #MARTiGenomeGroups  version=2
    #key  molecule  length  kind  name
    a:GCF_000005845.2  NC_000913.3  4641652  chromosome  -

Keep the two files together. The table only needs building once per database version.
"""
import argparse
import gzip
import os
import re
import subprocess
import sys
from pathlib import Path

HEADER = ("#MARTiGenomeTable\tversion=4\ttaxidGrouping={grouping}\tsortedBy=normalisedAccession"
          "\tgroups={groups}\tsource={source}")
COLUMNS = "#accession\tgroup_id\ttaxid\tlength\tmolecule\tkind\tname"
GROUPS_HEADER = "#MARTiGenomeGroups\tversion=2"
GROUPS_COLUMNS = "#key\tmolecule\tlength\tkind\tname"
ORGANELLE_KINDS = {"mitochondrion", "plastid"}
DB_TAGS = {"ref", "gb", "emb", "dbj", "tpg", "tpe", "tpd", "pdb"}

# Organelle kinds, and the suffix added to a genome key so organelles form genomes of their own
KIND_SUFFIX = {"mitochondrion": ":MT", "plastid": ":PT"}
# NCBI assembly report Assigned-Molecule-Location/Type values
MITOCHONDRIAL_TYPES = {"mitochondrion", "kinetoplast"}
PLASTID_TYPES = {"chloroplast", "plastid", "apicoplast", "cyanelle", "chromatophore", "leucoplast",
                 "proplastid", "chromoplast"}


def normalise_accession(accession):
    """Must match GenomeTable.normaliseAccession in the engine: drop any database prefix
    ("gi|123|ref|NC_1.1|") and a numeric version ("NC_1.1" -> "NC_1")."""
    a = accession.strip()
    if "|" in a:
        parts = a.split("|")
        found = None
        for i in range(len(parts) - 1):
            if parts[i] in DB_TAGS:
                found = parts[i + 1]
                break
        if found is None:
            for part in reversed(parts):
                if part:
                    found = part
                    break
        if found is not None:
            a = found
    dot = a.rfind(".")
    if 0 < dot < len(a) - 1 and a[dot + 1:].isdigit():
        a = a[:dot]
    return a


def group_key(group, taxid, molecule, taxid_grouping, kind="-"):
    """Must match GenomeTable.groupKey in the engine. Organelles get their own genome."""
    suffix = KIND_SUFFIX.get(kind, "")
    if group and group != "-":
        return "a:" + group + suffix
    if taxid_grouping and taxid not in ("", "0", "-"):
        return "t:" + taxid + suffix
    return "c:" + molecule


def kind_from_title(title):
    """Sequence kind from a title, e.g. "Homo sapiens mitochondrion, complete genome" or
    "Vibrio cholerae O1 chromosome II, complete sequence"."""
    t = title.lower()
    if "mitochondri" in t or "kinetoplast" in t:
        return "mitochondrion"
    if any(w in t for w in ("chloroplast", "plastid", "apicoplast", "plastome", "cyanelle")):
        return "plastid"
    if re.search(r"\bplasmid\b", t):
        return "plasmid"
    if re.search(r"\bchromosome\b", t):
        return "chromosome"
    return "-"


def name_from_title(title, kind):
    """Short name from a title: "chromosome II" -> "II", "plasmid pO157" -> "pO157"."""
    if kind in ("chromosome", "plasmid"):
        m = re.search(r"\b" + kind + r"\s+([^\s,;]+)", title, re.IGNORECASE)
        if m and m.group(1).lower() not in ("complete", "sequence", "genome", "and", "of", "from"):
            return m.group(1)
    if kind == "mitochondrion":
        return "MT"
    if kind == "plastid":
        return "PT"
    return "-"


def kind_from_location(location):
    """Sequence kind from an assembly report Assigned-Molecule-Location/Type value."""
    loc = location.strip().lower()
    if loc in MITOCHONDRIAL_TYPES:
        return "mitochondrion"
    if loc in PLASTID_TYPES:
        return "plastid"
    if loc == "chromosome":
        return "chromosome"
    if loc == "plasmid":
        return "plasmid"
    return "-"


# Sequence-Name values in NCBI assembly reports that aren't real names
NOT_NAMES = {"na", "anonymous", "unnamed", "unknown", "-"}


def clean_name(name):
    name = name.strip()
    return name if name and name.lower() not in NOT_NAMES and "\t" not in name else "-"


def is_complete_genome(title):
    return "complete genome" in title.lower()


def open_text(path):
    path = str(path)
    if path.endswith(".gz"):
        return gzip.open(path, "rt", encoding="utf-8", errors="replace")
    return open(path, encoding="utf-8", errors="replace")


def rows_from_blastdb(db, min_length, complete_min_length, blastdbcmd):
    """Yield (accession, group, taxid, length, molecule, kind, name) for every sequence of at least
    min_length, and every sequence of at least complete_min_length titled as a complete genome
    (complete_min_length None: don't keep short complete genomes)."""
    cmd = [blastdbcmd, "-db", db, "-entry", "all", "-outfmt", "%a\t%T\t%l\t%t"]
    print("Running: " + " ".join(cmd), file=sys.stderr)
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True, bufsize=1 << 20,
                            encoding="utf-8", errors="replace")
    seen = kept = kept_complete = 0
    for line in proc.stdout:
        fields = line.rstrip("\n").split("\t")
        if len(fields) < 3:
            continue
        seen += 1
        if seen % 10_000_000 == 0:
            print(f"  {seen:,} sequences read, {kept:,} kept", file=sys.stderr)
        try:
            length = int(fields[2])
        except ValueError:
            continue
        title = fields[3] if len(fields) > 3 else ""
        if length < min_length:
            if complete_min_length is None or length < complete_min_length or not is_complete_genome(title):
                continue
            kept_complete += 1
        taxid = fields[1] if fields[1].isdigit() else "0"
        kept += 1
        kind = kind_from_title(title)
        yield fields[0], "-", taxid, length, fields[0], kind, name_from_title(title, kind)
    if proc.wait() != 0:
        sys.exit(f"Error: blastdbcmd exited with code {proc.returncode}")
    print(f"{seen:,} sequences read, {kept:,} kept ({kept - kept_complete:,} of at least {min_length:,} bp, "
          f"{kept_complete:,} shorter complete genomes)", file=sys.stderr)


def read_assembly_summary(path):
    """assembly accession -> taxid (strain-level where NCBI gives one)."""
    taxids = {}
    with open_text(path) as fh:
        for line in fh:
            if line.startswith("#"):
                continue
            f = line.rstrip("\n").split("\t")
            if len(f) > 5:
                taxids[f[0]] = f[5]
    return taxids


def rows_from_assembly_reports(summary, reports_dir):
    taxids = read_assembly_summary(summary)
    reports = sorted(Path(reports_dir).rglob("*_assembly_report.txt*"))
    if not reports:
        sys.exit(f"Error: no *_assembly_report.txt files found under {reports_dir}")
    n_asm = 0
    for report in reports:
        asm = re.match(r"(GC[AF]_\d+\.\d+)", report.name)
        if not asm:
            print(f"Warning: can't get assembly accession from {report.name}, skipped", file=sys.stderr)
            continue
        asm = asm.group(1)
        taxid = taxids.get(asm, "0")
        n_asm += 1
        with open_text(report) as fh:
            for line in fh:
                if line.startswith("#"):
                    continue
                f = line.rstrip("\n").split("\t")
                if len(f) < 9 or not f[8].isdigit():
                    continue
                length = int(f[8])
                kind = kind_from_location(f[3])
                name = clean_name(f[0])
                # List both the GenBank and RefSeq accessions so the table matches whichever the
                # BLAST database uses. Both belong to the same genome.
                accs = [acc for acc in (f[6], f[4]) if acc and acc != "na"]
                for acc in accs:
                    yield acc, asm, taxid, length, accs[0], kind, name
    print(f"{n_asm:,} assemblies read", file=sys.stderr)


def read_taxid_map(path):
    m = {}
    if path:
        with open_text(path) as fh:
            for line in fh:
                f = line.split()
                if len(f) >= 2:
                    m[f[0]] = f[1]
    return m


def rows_from_fasta(files, taxid_map_file):
    taxid_map = read_taxid_map(taxid_map_file)
    for path in files:
        group = re.sub(r"\.(fa|fna|fasta|fas)(\.gz)?$", "", Path(path).name)
        acc, length, kind, name = None, 0, "-", "-"
        with open_text(path) as fh:
            for line in fh:
                if line.startswith(">"):
                    if acc:
                        yield acc, group, taxid_map.get(acc, taxid_map.get(group, "0")), length, acc, kind, name
                    header = line[1:].strip()
                    acc, length, kind = header.split()[0], 0, kind_from_title(header)
                    name = name_from_title(header, kind)
                else:
                    length += len(line.strip())
        if acc:
            yield acc, group, taxid_map.get(acc, taxid_map.get(group, "0")), length, acc, kind, name


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--blastdb", help="BLAST database to read with blastdbcmd (e.g. core_nt)")
    src.add_argument("--assembly-summary", help="NCBI assembly_summary.txt (use with --assembly-reports)")
    src.add_argument("--fasta", nargs="+", help="FASTA files, one genome per file (may be gzipped)")
    p.add_argument("--assembly-reports", help="Directory holding *_assembly_report.txt files")
    p.add_argument("--taxid-map", help="With --fasta: file of 'accession_or_file_stem taxid' pairs")
    p.add_argument("--min-length", type=int, default=None,
                   help="Keep only sequences at least this long. Default: 100000 with --blastdb, 0 otherwise")
    p.add_argument("--complete-genome-min-length", type=int, default=1000,
                   help="With --blastdb: also keep shorter sequences titled 'complete genome' (viruses, "
                        "mitochondria, plastids) of at least this length. Default 1000")
    p.add_argument("--no-complete-genomes", action="store_true",
                   help="With --blastdb: don't keep short complete genomes, only sequences of --min-length")
    p.add_argument("--taxid-grouping", choices=["yes", "no"], default=None,
                   help="Allow the engine to group ungrouped contigs by strain taxid. "
                        "Default: no with --blastdb (correct for nt / core_nt), yes otherwise")
    p.add_argument("--blastdbcmd", default="blastdbcmd", help="Path to blastdbcmd")
    p.add_argument("--output", required=True, help="Output table")
    a = p.parse_args()

    if a.blastdb:
        min_length = 100_000 if a.min_length is None else a.min_length
        grouping = a.taxid_grouping or "no"
        complete = None if a.no_complete_genomes else a.complete_genome_min_length
        rows = rows_from_blastdb(a.blastdb, min_length, complete, a.blastdbcmd)
        source = f"blastdb:{os.path.basename(a.blastdb)}"
        min_length = 0   # applied while reading
    elif a.assembly_summary:
        if not a.assembly_reports:
            p.error("--assembly-summary needs --assembly-reports")
        min_length = a.min_length or 0
        grouping = a.taxid_grouping or "yes"
        rows = rows_from_assembly_reports(a.assembly_summary, a.assembly_reports)
        source = "assembly_reports"
    else:
        min_length = a.min_length or 0
        grouping = a.taxid_grouping or "yes"
        rows = rows_from_fasta(a.fasta, a.taxid_map)
        source = "fasta"

    # Keyed by the engine's lookup form; the first row wins if two accessions only differ by version
    seen = {}
    duplicates = 0
    for acc, group, taxid, length, molecule, kind, name in rows:
        if length < min_length:
            continue
        key = normalise_accession(acc)
        if key in seen:
            duplicates += 1
            continue
        seen[key] = (acc, group, taxid, length, molecule, kind, name)
    if duplicates:
        print(f"Warning: {duplicates:,} accessions were left out because another accession differing only in "
              f"version or prefix was already listed", file=sys.stderr)

    keys = sorted(seen)
    groups_file = a.output + ".groups"
    with open(a.output, "w", encoding="utf-8") as out:
        out.write(HEADER.format(grouping=grouping, groups=os.path.basename(groups_file), source=source) + "\n")
        out.write(COLUMNS + "\n")
        for key in keys:
            out.write("\t".join(str(v) for v in seen[key]) + "\n")

    # Genomes of more than one molecule, molecules in the order they first appear in the table
    # (the engine lines contigs up in that order, whichever way it reads the table)
    members = {}
    for key in keys:
        acc, group, taxid, length, molecule, kind, name = seen[key]
        gk = group_key(group, taxid, molecule, grouping == "yes", kind)
        mols = members.setdefault(gk, {})
        if molecule not in mols:
            mols[molecule] = (length, kind, name)
    with open(groups_file, "w", encoding="utf-8") as out:
        out.write(GROUPS_HEADER + "\n")
        out.write(GROUPS_COLUMNS + "\n")
        for gk in sorted(members):
            if len(members[gk]) > 1:
                for molecule, (length, kind, name) in members[gk].items():
                    out.write(f"{gk}\t{molecule}\t{length}\t{kind}\t{name}\n")

    n_groups = len({v[1] for v in seen.values() if v[1] != "-"})
    n_organelle = sum(1 for v in seen.values() if v[5] in ORGANELLE_KINDS)
    print(f"Wrote {len(seen):,} sequences" + (f" in {n_groups:,} genomes" if n_groups else "") +
          (f", {n_organelle:,} of them organelle sequences" if n_organelle else "") +
          f", to {a.output} (and {os.path.basename(groups_file)})", file=sys.stderr)


if __name__ == "__main__":
    main()
