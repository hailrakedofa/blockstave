# Blockstave

**Find missing Ethereum block ranges and turn them into a precise `eth_getLogs` backfill queue.** Blockstave is a single offline HTML file for people maintaining event indexers. It reads *request intervals*, not wallet addresses, event rows or an RPC endpoint.

A gap between two emitted events doesn't tell you that your index missed a block. A successful query with no matches still counts as a completed scan. Blockstave starts from that distinction.

![Blockstave showing 79.4% scanned coverage, three gaps, and six backfill jobs in the built-in example](docs/workspace.png)

## Try it in a minute

1. Download [**Blockstave.html**](Blockstave.html) (on GitHub, open the file and choose **Download raw file**) and open it in your browser. No install, server, API key or internet connection is needed.
2. In the built-in synthetic example, select **G02** in the interval index. Two completed scans stop at `20480519` and resume at `20480521`. The missing block `20480520` gets its own job. Select **View selected jobs** to reach it.
3. Try **Rescans**. Those are real overlaps in the journal, *not* additional missing blocks. Switch back to **Gaps** and export the entire queue as **JSON** or **CSV**.

The example window is **20,480,000–20,480,999**. The nine journal rows include a failure, a pending request and one completed scan outside the window. After clipping, **794 of 1,000** blocks are covered, including **50** rescanned blocks. There are **206** missing blocks:

| Inclusive gap | Blocks | Jobs at a 64-block cap |
| --- | ---: | ---: |
| 20,480,295–20,480,359 | 65 | 2 |
| 20,480,520 | 1 | 1 |
| 20,480,810–20,480,949 | 140 | 3 |

That's **six non-overlapping jobs**, not a replay of the entire 1,000-block window. Inspect the actual [sample manifest](docs/example-manifest.txt), [JSON export](docs/example-plan.json) or [CSV export](docs/example-plan.csv). [Mobile screenshot](docs/mobile.png).

## Use your own scan journal

Open **Manifest**. Enter a chain ID, a label for the filter and snapshot, inclusive window endpoints, and the **maximum number of blocks per job** supported by your own provider. Paste request rows, or choose **Import .txt**, then **Analyze ranges**:

```text
# state   inclusive start   inclusive end
complete  0x10              0x1f
failed    32                40
pending   41                49
```

- Use only completed, durably processed requests from the **same chain, filter and canonical snapshot**. Include successful empty responses. A response fetched but not yet committed to your index does not prove the index has caught up.
- Each row has exactly three whitespace-separated fields. Empty lines and lines beginning with `#` are ignored. Bounds accept non-negative decimal or compact `0x` quantities; do not use thousands separators, leading zeroes or changing tags such as `latest`. Maximum input value: `2^256 − 1`.
- A blank journal is valid and leaves the whole chosen window unscanned. Malformed input stops analysis with a line-specific error; it is not silently dropped. Editing any field invalidates the old plan.
- Inspect each gap or contiguous rescanned interval. The proportional map uses texture as well as color. A diamond flags even a subpixel gap; the interval index gives exact boundaries. The queue supports paging and jumping directly to a job in large plans.
- Exported JSON includes scope, chain ID and job size. Each job has exact decimal strings and compact hexadecimal `fromBlock` / `toBlock` strings. These are **range records, not runnable requests**; retain the original filter. CSV has one row per job. For long numeric fields, import CSV columns as **text** in spreadsheet software, or use JSON.

## Scope and limits

Blockstave does not fetch blocks, send requests, store your data, connect a wallet or certify on-chain completeness. It cannot detect a changed filter, reorganization, truncated provider response, incorrect journal or uncommitted write. Reconcile against your own durable state before resuming a backfill. Chain ID and scope are operator-supplied labels, not independent verification. Do not mix one-block hash queries with a numeric range journal.

Up to **2,000 request rows**, **180,000 characters** (180,000 bytes per file import) and **10,000 exported jobs**. Larger computed plans remain inspectable without constructing every job; narrow the window or increase the cap to export. Inputs stay in this tab's memory, and reloading restores the example. Requires a modern browser with JavaScript and BigInt.

Official references: [Ethereum JSON-RPC: eth_getLogs](https://ethereum.org/en/developers/docs/apis/json-rpc/#eth_getlogs) describes filters and returned log entries. [EIP-1474: quantity encoding](https://eips.ethereum.org/EIPS/eip-1474#quantity) defines the compact hexadecimal representation used for exported boundaries.

## Build and verify

The distribution has no package or build-time dependencies beyond Node for rebuilding:

```sh
node build.cjs           # regenerate the single HTML file
node build.cjs --check   # ensure the distributed file is byte-identical
npm test
```

The core uses a sorted endpoint sweep with `BigInt`. Analysis is O(r log r) in the number of request rows, not the size of the block window. Jobs are addressed by gap and offset; they're generated only when displayed or exported. [Verification notes](docs/VERIFICATION.md) include the independent per-block oracle, offline browser scenarios, accessibility tests and untested environments.
