"""Adapter for the genuine validation-selected topic-GRU ensemble."""
import sys
from pathlib import Path
import torch

MODEL = Path(__file__).resolve().parent/'model'
sys.path.insert(0, str(MODEL))
from accuracy_upgrade import Predictor as UpgradePredictor


class Predictor(UpgradePredictor):
    def __init__(self, folder):
        torch.set_num_threads(2)
        super().__init__(folder)
