//! The rules of the game, without anything about Cloudflare: plain code that `cargo test` can check.
//! `api/worker` connects it to the phones, the clock and the storage.

pub mod catalog;
pub mod engine;
pub mod protocol;
pub mod scoring;
mod view;

/// Where random choices come from: the server's secure source, or a fixed one in tests.
pub trait Random {
    fn next_u32(&mut self) -> u32;

    /// A number from 0 to `n - 1`.
    fn below(&mut self, n: usize) -> usize {
        ((u64::from(self.next_u32()) * n as u64) >> 32) as usize
    }

    fn shuffle<T>(&mut self, list: &mut [T]) {
        for i in (1..list.len()).rev() {
            list.swap(i, self.below(i + 1));
        }
    }

    /// Letters that are hard to confuse when read aloud or typed from a TV.
    fn letters(&mut self, n: usize) -> String {
        const LETTERS: &[u8] = b"ABCDEFGHJKLMNPRSTUVWXYZ";
        (0..n)
            .map(|_| LETTERS[self.below(LETTERS.len())] as char)
            .collect()
    }

    /// A secret: 128 random bits.
    fn token(&mut self) -> String {
        (0..4).map(|_| format!("{:08x}", self.next_u32())).collect()
    }
}
